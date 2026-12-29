import { createLinkPreviews } from "@arashnrim/design/link-preview";

// The design package's integration downloads General Sans to the same folder.
const previews = createLinkPreviews("node_modules/.astro/general-sans");

export const renderPostPreview = async (title: string) =>
  (await previews).renderTitle(title, {
    before: { text: "fn(", font: "mono" },
    after: { text: ")", font: "mono" },
    gap: 0.04,
  });

export const renderDefaultPreview = async () =>
  (await previews).renderName({ text: "function()", font: "mono" });
