import Conversation from "@components/Conversation.astro";
import ConversationMessage from "@components/ConversationMessage.astro";
import PostImage from "@components/PostImage.astro";
import Prompt from "@components/Prompt.astro";
import Resource from "@components/Resource.astro";
import Spoiler from "@components/Spoiler.astro";

// Pass these wherever a post's <Content /> is rendered, so that posts can use
// them without importing them.
export const mdxComponents = {
  Conversation,
  ConversationMessage,
  PostImage,
  Prompt,
  Resource,
  Spoiler,
};
