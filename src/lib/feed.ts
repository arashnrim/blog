import { ELEMENT_NODE, TEXT_NODE, parse, renderSync } from "ultrahtml";
import type { ElementNode, Node, TextNode } from "ultrahtml";

/*
 * Turns a post's rendered HTML into markup that is safe and readable in feed
 * readers: no scripts, styles or interactive widgets, absolute URLs only, and
 * site components (code blocks, prompts, spoilers, embeds) rewritten as plain
 * HTML. ultrahtml is used only to parse and print; the allowlist lives here
 * because its sanitizer mishandles attributes.
 */

const allowedAttributes: Record<string, string[]> = {
  a: ["href", "title"],
  abbr: ["title"],
  b: [],
  blockquote: [],
  br: [],
  code: [],
  del: [],
  em: [],
  figcaption: [],
  figure: [],
  h1: ["id"],
  h2: ["id"],
  h3: ["id"],
  h4: ["id"],
  h5: ["id"],
  h6: ["id"],
  hr: [],
  i: [],
  img: ["src", "srcset", "sizes", "alt", "width", "height"],
  kbd: [],
  li: ["id"],
  ol: ["start"],
  p: [],
  picture: [],
  pre: [],
  s: [],
  source: ["srcset", "sizes", "type"],
  strong: [],
  sub: [],
  sup: ["id"],
  table: [],
  tbody: [],
  td: ["align"],
  th: ["align"],
  thead: [],
  tr: [],
  u: [],
  ul: [],
};

const blacklistedElements = new Set([
  "button",
  "form",
  "input",
  "link",
  "meta",
  "noscript",
  "script",
  "style",
  "svg",
  "template",
]);

const urlAttributes = new Set(["href", "src"]);

const decodeEntities = (value: string): string => {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
};

/** ultrahtml prints attribute values verbatim, so escape what we write. */
const escapeAttribute = (value: string): string => {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
};

/**
 * ultrahtml ends a tag at the first ">", even inside an attribute. Code blocks
 * keep their code in one for the copy button, so a "<path>" there would swallow
 * the rest of the post.
 */
const prepareForParsing = (html: string): string => {
  return html.replace(/<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi, (tag) =>
    tag.replace(/"[^"]*"|'[^']*'/g, (value) =>
      value.replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    ),
  );
};

const text = (value: string): TextNode => {
  return { type: TEXT_NODE, value } as TextNode;
};

const element = (
  name: string,
  attributes: Record<string, string> = {},
  children: Node[] = [],
): ElementNode => {
  return { type: ELEMENT_NODE, name, attributes, children } as ElementNode;
};

const classes = (node: ElementNode): string[] => {
  return (node.attributes.class ?? "").split(/\s+/);
};

const find = (
  node: Node,
  predicate: (el: ElementNode) => boolean,
): ElementNode | undefined => {
  if (node.type !== ELEMENT_NODE && !("children" in node)) return undefined;
  for (const child of (node as ElementNode).children ?? []) {
    if (child.type === ELEMENT_NODE && predicate(child as ElementNode)) {
      return child as ElementNode;
    }
    const found = find(child, predicate);
    if (found) return found;
  }
  return undefined;
};

const findAll = (
  node: Node,
  predicate: (el: ElementNode) => boolean,
  out: ElementNode[] = [],
): ElementNode[] => {
  for (const child of (node as ElementNode).children ?? []) {
    if (child.type === ELEMENT_NODE && predicate(child as ElementNode)) {
      out.push(child as ElementNode);
    } else {
      findAll(child, predicate, out);
    }
  }
  return out;
};

/** Text content, still entity-encoded as parsed, so it can be printed as-is. */
const rawText = (node: Node): string => {
  if (node.type === TEXT_NODE) return (node as TextNode).value;
  return ((node as ElementNode).children ?? []).map(rawText).join("");
};

interface Context {
  base: URL;
}

const absolutize = (value: string, ctx: Context): string => {
  try {
    return new URL(decodeEntities(value), ctx.base).href;
  } catch {
    return decodeEntities(value);
  }
};

const absolutizeSrcset = (value: string, ctx: Context): string => {
  return decodeEntities(value)
    .split(",")
    .map((candidate) => {
      const [url, ...descriptor] = candidate.trim().split(/\s+/);
      return [absolutize(url, ctx), ...descriptor].join(" ");
    })
    .join(", ");
};

const reformatCodeBlock = (node: ElementNode): Node[] => {
  const title = find(node, (el) => classes(el).includes("title"));
  const lines = findAll(node, (el) => classes(el).includes("ec-line"));
  const code = lines.length
    ? lines.map(rawText).join("\n")
    : rawText(find(node, (el) => el.name === "code") ?? node);
  const out: Node[] = [];
  const titleText = title ? rawText(title).trim() : "";
  if (titleText) {
    out.push(element("p", {}, [element("code", {}, [text(titleText)])]));
  }
  out.push(element("pre", {}, [element("code", {}, [text(code)])]));
  return out;
};

const reformatPrompt = (node: ElementNode, ctx: Context): Node[] => {
  const children = node.children.flatMap((child) => {
    if (
      child.type === ELEMENT_NODE &&
      classes(child as ElementNode).includes("prompt__title")
    ) {
      return [
        element("p", {}, [element("strong", {}, clean(child.children, ctx))]),
      ];
    }
    return clean([child], ctx);
  });
  return [element("blockquote", {}, children)];
};

const reformatSpoiler = (ctx: Context): Node[] => {
  return [
    element("em", {}, [
      text("["),
      element("a", { href: escapeAttribute(ctx.base.href) }, [
        text("spoiler hidden; read it on the blog"),
      ]),
      text("]"),
    ]),
  ];
};

const reformatEmbed = (node: ElementNode): Node[] => {
  const src = decodeEntities(node.attributes.src ?? "");
  if (!src) return [];
  let href = src;
  let label = node.attributes.title || "View the embedded content";
  const isFromYouTube = src.match(
    /^https?:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/,
  );
  if (isFromYouTube) {
    href = `https://www.youtube.com/watch?v=${isFromYouTube[1]}`;
    label = "Watch the video on YouTube";
  }
  return [
    element("p", {}, [
      element("a", { href: escapeAttribute(href) }, [text(label)]),
    ]),
  ];
};

const cleanElement = (node: ElementNode, ctx: Context): Node[] => {
  const name = node.name.toLowerCase();
  const cls = classes(node);

  if (blacklistedElements.has(name)) return [];
  if (cls.includes("expressive-code")) return reformatCodeBlock(node);
  if (cls.includes("prompt")) return reformatPrompt(node, ctx);
  if (cls.includes("spoiler-content")) return reformatSpoiler(ctx);
  if (name === "iframe") return reformatEmbed(node);

  const children = clean(node.children ?? [], ctx);
  const allowed = allowedAttributes[name];
  // Anything not allowlisted is unwrapped: the element goes, its content stays.
  if (!allowed) return children;

  const attributes: Record<string, string> = {};
  for (const attribute of allowed) {
    const value = node.attributes[attribute];
    if (value === undefined) continue;
    if (urlAttributes.has(attribute)) {
      attributes[attribute] = escapeAttribute(absolutize(value, ctx));
    } else if (attribute === "srcset") {
      attributes[attribute] = escapeAttribute(absolutizeSrcset(value, ctx));
    } else {
      attributes[attribute] = value;
    }
  }
  return [element(name, attributes, children)];
};

const clean = (nodes: Node[], ctx: Context): Node[] => {
  return nodes.flatMap((node) => {
    if (node.type === TEXT_NODE) return [node];
    if (node.type === ELEMENT_NODE)
      return cleanElement(node as ElementNode, ctx);
    return []; // comments, doctypes
  });
};

export const generateFeedHTML = (html: string, postUrl: URL): string => {
  const doc = parse(prepareForParsing(html));
  doc.children = clean(doc.children, { base: postUrl });
  return renderSync(doc).trim();
};
