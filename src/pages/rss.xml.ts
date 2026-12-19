import rss from "@astrojs/rss";
import { getContainerRenderer as getMdxRenderer } from "@astrojs/mdx/container-renderer";
import type { APIRoute } from "astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { loadRenderers } from "astro:container";
import { getCollection, render } from "astro:content";
import { generateFeedHTML } from "@lib/feed";
import { mdxComponents } from "@lib/mdxComponents";
import { getLastModifiedDate, sortByPublishedDate } from "@lib/posts";

export const GET: APIRoute = async (context) => {
  const site = context.site ?? new URL(context.url.origin);
  // Relative URLs in post content are resolved against the production site,
  // except in dev, where assets are served from dev-only paths (/_image, /@fs)
  // that exist only on the local server.
  const contentBase = import.meta.env.DEV ? new URL(context.url.origin) : site;
  const posts = sortByPublishedDate(await getCollection("posts"));
  const topics = await getCollection("topics");
  const topicNames = new Map(topics.map((t) => [t.id, t.data.name]));

  // Render each post's MDX (components included) to HTML for full-text items.
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getMdxRenderer()]),
  });

  const items = await Promise.all(
    posts.map(async (post) => {
      const link = `/posts/${post.id}`;
      const { Content } = await render(post);
      const html = await container.renderToString(Content, {
        props: { components: mdxComponents },
      });

      return {
        title: post.data.title,
        description: post.data.description,
        pubDate: post.data.publishedDate,
        link,
        content: generateFeedHTML(html, new URL(link, contentBase)),
        categories: (post.data.topics ?? [])
          .map((topic) => topicNames.get(topic.id))
          .filter((name): name is string => Boolean(name)),
        customData: `<dc:creator>Arash Nur Iman</dc:creator>`,
      };
    }),
  );

  // The feed last changed when its newest post was published or updated; using
  // that instead of the build time keeps the output stable between builds.
  const lastChanged = new Date(
    Math.max(...posts.map((post) => getLastModifiedDate(post).valueOf())),
  );

  return rss({
    title: "function()",
    description:
      "Arash's blog: a space for the gathering of thoughts, experiences, and reflections as an aspiring technologist, introspective human, and lifelong student.",
    site,
    trailingSlash: false,
    xmlns: {
      atom: "http://www.w3.org/2005/Atom",
      dc: "http://purl.org/dc/elements/1.1/",
    },
    customData: [
      "<language>en-SG</language>",
      `<lastBuildDate>${lastChanged.toUTCString()}</lastBuildDate>`,
      `<atom:link href="${new URL("rss.xml", site).href}" rel="self" type="application/rss+xml"/>`,
    ].join(""),
    items,
  });
};
