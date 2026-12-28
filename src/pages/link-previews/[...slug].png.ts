import { renderDefaultPreview, renderPostPreview } from "@lib/linkPreview";
import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";

export const getStaticPaths = (async () => {
  const posts = await getCollection("posts");
  return [
    { params: { slug: "default" }, props: {} },
    ...posts.map((post) => ({
      params: { slug: `posts/${post.id}` },
      props: { title: post.data.title },
    })),
  ];
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ title?: string }> = async ({ props }) => {
  const image = props.title
    ? await renderPostPreview(props.title)
    : await renderDefaultPreview();
  return new Response(image, { headers: { "Content-Type": "image/png" } });
};
