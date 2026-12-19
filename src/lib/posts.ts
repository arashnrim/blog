import type { CollectionEntry } from "astro:content";

type Post = CollectionEntry<"posts">;

export function getLastModifiedDate(post: Post): Date {
  return post.data.updatedDate ?? post.data.publishedDate;
}

export function sortByLastModifiedDate(posts: Post[]): Post[] {
  return [...posts].sort(
    (a, b) =>
      getLastModifiedDate(b).valueOf() - getLastModifiedDate(a).valueOf(),
  );
}

export function sortByPublishedDate(posts: Post[]): Post[] {
  return [...posts].sort(
    (a, b) => b.data.publishedDate.valueOf() - a.data.publishedDate.valueOf(),
  );
}
