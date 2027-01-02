import { getCollection } from "astro:content";

const SERVICE = "https://webmention.io";
const TARGETS_PER_REQUEST = 50;
const MAX_EXCERPT_LENGTH = 280;

export const WEBMENTION_ENDPOINT = `${SERVICE}/arash.codes/webmention`;

/** The parts of a webmention.io entry used here. Other sites write them all. */
interface Entry {
  author?: { name?: string | null };
  url?: string;
  name?: string;
  published?: string | null;
  content?: { text?: string };
  "wm-received": string;
  "wm-source": string;
  "wm-target": string;
}

export interface Webmention {
  author: string;
  url: string;
  excerpt?: string;
  date: Date;
}

const isWebLink = (url = "") =>
  URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);

const shorten = (text: string): string => {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= MAX_EXCERPT_LENGTH) return line;
  return `${line.slice(0, MAX_EXCERPT_LENGTH).replace(/\s+\S*$/, "")}…`;
};

const parseEntry = (entry: Entry): Webmention => {
  const url = isWebLink(entry.url) ? entry.url! : entry["wm-source"];
  const published = new Date(entry.published ?? "");

  return {
    author: entry.author?.name?.trim() || new URL(url).hostname,
    url,
    excerpt: shorten(entry.content?.text || entry.name || "") || undefined,
    date: Number.isNaN(published.valueOf())
      ? new Date(entry["wm-received"])
      : published,
  };
};

const fetchEntries = async (targets: string[]): Promise<Entry[]> => {
  const query = new URLSearchParams({ "per-page": "1000", "sort-dir": "up" });
  // Likes and reposts are left out on purpose: only words show up on the blog.
  for (const type of ["in-reply-to", "mention-of"])
    query.append("wm-property[]", type);
  for (const target of targets) query.append("target[]", target);

  const response = await fetch(`${SERVICE}/api/mentions.jf2?${query}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`webmention.io said ${response.status}`);
  return (await response.json()).children;
};

const fetchAll = async (): Promise<Map<string, Webmention[]>> => {
  const posts = await getCollection("posts");
  const targets = posts.map(
    (post) => new URL(`/posts/${post.id}`, import.meta.env.SITE).href,
  );

  const mentions = new Map<string, Webmention[]>();
  try {
    for (let i = 0; i < targets.length; i += TARGETS_PER_REQUEST) {
      const batch = targets.slice(i, i + TARGETS_PER_REQUEST);
      for (const entry of await fetchEntries(batch)) {
        const target = entry["wm-target"];
        mentions.set(target, [
          ...(mentions.get(target) ?? []),
          parseEntry(entry),
        ]);
      }
    }
  } catch (error) {
    // The blog should still build when webmention.io is down.
    console.warn("Couldn't load webmentions:", error);
  }
  return mentions;
};

let all: ReturnType<typeof fetchAll> | undefined;

/** Replies and mentions from other sites, oldest first, as of the last build */
export const getWebmentions = async (postURL: URL): Promise<Webmention[]> => {
  all ??= fetchAll();
  return (await all).get(postURL.href) ?? [];
};
