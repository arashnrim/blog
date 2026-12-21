import design, { fontStacks } from "@arashnrim/design";
import mdx from "@astrojs/mdx";
import vercel from "@astrojs/vercel";
import icon from "astro-icon";
import { defineConfig } from "astro/config";

import sitemap from "@astrojs/sitemap";

import expressiveCode from "astro-expressive-code";

// https://astro.build/config
export default defineConfig({
  site: "https://blog.arash.codes",
  integrations: [
    design(),
    expressiveCode({
      themes: ["github-dark-default"],
      styleOverrides: {
        uiFontFamily: fontStacks.sans,
        codeFontFamily: fontStacks.mono,
      },
    }),
    mdx(),
    icon(),
    sitemap({
      filter: (page) => !new URL(page).pathname.startsWith("/topics/"),
      serialize: (item) => {
        return {
          ...item,
          url: item.url === "/" ? item.url : item.url.replace(/\/$/, ""),
        };
      },
    }),
  ],
  adapter: vercel(),
});
