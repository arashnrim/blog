import { parse } from "parse5";
import { parseArgs } from "node:util";

const BLOG = "https://blog.arash.codes";
const HELP = `Tells the sites that a post links to about it, with webmentions.

  pnpm webmentions                    Lists who would hear about the newest post
  pnpm webmentions hello-world        Lists them for another post
  pnpm webmentions hello-world --send Sends the webmentions

The post has to be live first, because those sites visit it to check the link.`;

const request = (url, options) =>
  fetch(url, {
    ...options,
    headers: { "User-Agent": "Mozilla/5.0 (compatible; Webmention)" },
    signal: AbortSignal.timeout(15_000),
  });

function* getElements(node) {
  for (const child of node.childNodes ?? []) {
    if (child.tagName) yield child;
    yield* getElements(child);
  }
}

const getAttribute = (element, name) =>
  element.attrs.find((attribute) => attribute.name === name)?.value;

const isOwnSite = ({ hostname }) => /(^|\.)arash\.codes$/.test(hostname);

const isLocal = ({ hostname }) =>
  /^(localhost|127\.[\d.]+|\[::1\])$|\.localhost$/.test(hostname);

const hasWebmentionRel = (rel = "") =>
  rel.toLowerCase().split(/\s+/).includes("webmention");

const getNewestPost = async () => {
  const feed = await (await request(`${BLOG}/rss.xml`)).text();
  return feed.match(/\/posts\/([^<\s]+)<\/link>/)[1];
};

const getLinks = async (source) => {
  const response = await request(source);
  if (!response.ok) {
    console.error(`${source} isn't live (it answered ${response.status}).`);
    process.exit(1);
  }

  const page = parse(await response.text());
  const content = getElements(page).find((element) =>
    getAttribute(element, "class")?.split(/\s+/).includes("e-content"),
  );
  const links = [...getElements(content)]
    .filter(({ tagName }) => tagName === "a")
    .map((element) => getAttribute(element, "href") ?? "")
    .filter((href) => /^https?:/i.test(href) && URL.canParse(href))
    .filter((href) => !isOwnSite(new URL(href)) && !isLocal(new URL(href)));
  return [...new Set(links)];
};

// The order here, headers and then the first element, is set by the specification:
// https://www.w3.org/TR/webmention/#sender-discovers-receiver-webmention-endpoint
const findEndpoint = async (target) => {
  const response = await request(target);

  const header = (response.headers.get("link") ?? "")
    .split(/,(?=\s*<)/)
    .map((link) => link.match(/<([^>]*)>(.*)/))
    .find((link) =>
      hasWebmentionRel(link?.[2].match(/;\s*rel\s*=\s*"?([^";]*)/i)?.[1]),
    );
  if (header) return new URL(header[1], response.url);

  if (!response.headers.get("content-type")?.includes("html")) return;
  const element = getElements(parse(await response.text())).find(
    (element) =>
      ["link", "a"].includes(element.tagName) &&
      hasWebmentionRel(getAttribute(element, "rel")) &&
      getAttribute(element, "href") !== undefined,
  );
  if (element) return new URL(getAttribute(element, "href"), response.url);
};

const check = async (target) => {
  try {
    const endpoint = await findEndpoint(target);
    return { target, endpoint: endpoint && !isLocal(endpoint) && endpoint };
  } catch (error) {
    return { target, problem: error.cause?.code ?? error.message };
  }
};

const send = async (source, { target, endpoint }) => {
  try {
    const { ok, status } = await request(endpoint, {
      method: "POST",
      body: new URLSearchParams({ source, target }),
    });
    return ok ? "Sent" : `Refused (${status})`;
  } catch (error) {
    return `Failed (${error.cause?.code ?? error.message})`;
  }
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { send: { type: "boolean" }, help: { type: "boolean", short: "h" } },
});

if (values.help) {
  console.log(HELP);
  process.exit();
}

const source = `${BLOG}/posts/${positionals[0] ?? (await getNewestPost())}`;
const results = await Promise.all((await getLinks(source)).map(check));
const receivers = results.filter(({ endpoint }) => endpoint);
const unreachable = results.filter(({ problem }) => problem);

console.log(`${source}\n`);
for (const receiver of receivers) {
  const outcome = values.send ? await send(source, receiver) : "Would send";
  console.log(`${outcome}: ${receiver.target}`);
}
for (const { target, problem } of unreachable)
  console.log(`Couldn't check (${problem}): ${target}`);

console.log(
  `${receivers.length} of ${results.length} linked pages accept webmentions.`,
);
if (!values.send && receivers.length > 0)
  console.log("Nothing was sent. Add --send to send them.");
