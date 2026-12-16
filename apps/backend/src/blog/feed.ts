// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"; spec/frontend/blog.md, "Story: Read the blog"
import type { BlogBlock, BlogPost, BlogPostSummary } from "../client/blog.vibe";
import { escapedHtml } from "./body.ts";

export const siteOrigin = "https://slop.cash";
export const siteImage = { url: `${siteOrigin}/og-slop-cash.png`, width: 1200, height: 630 } as const;
const blogAddress = `${siteOrigin}/blog`;
const blogLine = "Guides, explainers and news from Slop.";
const inlineMarks = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\(https:\/\/[^\s)]+\)/gu;

type ListedPost = Pick<BlogPostSummary, "slug" | "title" | "summary" | "authorName" | "publishedAt" | "updatedAt" | "cover" | "video">;
type LivePost = ListedPost & { readonly publishedAt: string };

/** @throws {never} */
export function postAddress(slug: string): string {
  return `${blogAddress}/${slug}`;
}

/** @throws {never} */
export function playerAddress(slug: string): string {
  return `${siteOrigin}/api/v1/blog/posts/${slug}/player`;
}

/** @throws {never} */
function isLive<P extends ListedPost>(post: P): post is P & LivePost {
  return post.publishedAt !== null;
}

/** @throws {never} */
export function lastChanged(post: Pick<BlogPostSummary, "publishedAt" | "updatedAt">): string {
  return post.publishedAt !== null && post.publishedAt > post.updatedAt ? post.publishedAt : post.updatedAt;
}

/** @throws {never} */
function newest(posts: ReadonlyArray<ListedPost>): string | undefined {
  return posts.map(lastChanged).sort().at(-1);
}

/** @throws {never} */
function imageAddress(post: ListedPost): string {
  return post.cover === null ? siteImage.url : `${siteOrigin}${post.cover.url}`;
}

/** @throws {never} */
function escapedXml(text: string): string {
  return escapedHtml(text.replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, ""));
}

/** @throws {never} */
function element(name: string, text: string): string {
  return `<${name}>${escapedXml(text)}</${name}>`;
}

/** @throws {never} */
function videoEntry(post: LivePost): string {
  if (post.video === null) return "";
  const parts = [
    element("video:thumbnail_loc", imageAddress(post)),
    element("video:title", post.title),
    element("video:description", post.summary),
    element("video:content_loc", `${siteOrigin}${post.video.url}`),
    element("video:player_loc", playerAddress(post.slug)),
    element("video:publication_date", post.publishedAt),
  ];
  return `<video:video>${parts.join("")}</video:video>`;
}

/** @throws {never} */
function sitemapEntry(address: string, changed: string | undefined, video: string): string {
  return `  <url>${element("loc", address)}${changed === undefined ? "" : element("lastmod", changed)}${video}</url>`;
}

/** @throws {never} */
function sitemapShaped(post: LivePost): boolean {
  const instant = (at: string) => /^\d{4}-\d{2}-\d{2}T/u.test(at) && Number.isFinite(Date.parse(at));
  const path = (url: string) => /^\/[^\s"<>]+$/u.test(url);
  return /^[a-z0-9](?:[a-z0-9-]{1,78})[a-z0-9]$/u.test(post.slug)
    && instant(post.publishedAt) && instant(post.updatedAt)
    && (post.cover === null || path(post.cover.url))
    && (post.video === null || (path(post.video.url) && post.title.trim() !== "" && post.summary.trim() !== ""));
}

/** @throws {never} */
export function sitemapXml(posts: ReadonlyArray<ListedPost>): string {
  const seen = new Set<string>();
  const live = posts.filter(isLive).filter((post) => sitemapShaped(post) && !seen.has(post.slug) && (seen.add(post.slug), true));
  const entries = [sitemapEntry(blogAddress, newest(live), ""), ...live.map((post) => sitemapEntry(postAddress(post.slug), lastChanged(post), videoEntry(post)))];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${entries.join("\n")}
</urlset>
`;
}

/** @throws {never} */
function feedItem(post: LivePost): string {
  const address = postAddress(post.slug);
  const enclosure = post.video === null ? "" : `<enclosure url="${escapedXml(`${siteOrigin}${post.video.url}`)}" length="${post.video.sizeBytes}" type="${escapedXml(post.video.contentType)}" />`;
  const parts = [
    element("title", post.title),
    element("link", address),
    `<guid isPermaLink="true">${escapedXml(address)}</guid>`,
    element("pubDate", new Date(post.publishedAt).toUTCString()),
    element("dc:creator", post.authorName),
    element("description", escapedHtml(post.summary)),
    enclosure,
  ];
  return `    <item>${parts.join("")}</item>`;
}

/** @throws {never} */
export function feedXml(posts: ReadonlyArray<ListedPost>, limit: number): string {
  const live = posts.filter(isLive).slice(0, limit);
  const changed = newest(live);
  const channel = [
    element("title", "Slop blog"),
    element("link", blogAddress),
    element("description", blogLine),
    element("language", "en"),
    `<atom:link href="${blogAddress}/feed.xml" rel="self" type="application/rss+xml" />`,
    changed === undefined ? "" : element("lastBuildDate", new Date(changed).toUTCString()),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    ${channel.join("")}
${live.map(feedItem).join("\n")}
  </channel>
</rss>
`;
}

/** @throws {never} */
function plainText(text: string): string {
  return text.replace(inlineMarks, (whole: string, bold?: string, italic?: string, code?: string, label?: string) => bold ?? italic ?? code ?? label ?? whole);
}

/** @throws {never} */
function blockText(block: BlogBlock): string {
  switch (block.kind) {
    case "paragraph":
    case "heading":
      return plainText(block.text);
    case "quote":
    case "code":
    case "xpost":
      return block.text;
    case "list":
      return block.items.map(plainText).join("\n");
    case "image":
    case "video":
      return block.caption;
    default: {
      const _exhaustive: never = block;
      return _exhaustive;
    }
  }
}

/** @throws {never} */
export function postingJson(post: BlogPost & LivePost): string {
  const address = postAddress(post.slug);
  const image = imageAddress(post);
  const author = post.authorName === "Slop" ? { "@type": "Organization", name: "Slop", url: siteOrigin } : { "@type": "Person", name: post.authorName, url: blogAddress };
  const video = post.video === null ? undefined : {
    "@type": "VideoObject",
    name: post.title,
    description: post.summary,
    thumbnailUrl: image,
    uploadDate: post.publishedAt,
    contentUrl: `${siteOrigin}${post.video.url}`,
    embedUrl: playerAddress(post.slug),
    width: post.video.width,
    height: post.video.height,
  };
  const posting = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.summary,
    datePublished: post.publishedAt,
    dateModified: lastChanged(post),
    author,
    publisher: { "@type": "Organization", name: "Slop", url: siteOrigin, logo: { "@type": "ImageObject", url: `${siteOrigin}/slop-mark-512.png`, width: 512, height: 512 } },
    image,
    mainEntityOfPage: { "@type": "WebPage", "@id": address },
    articleBody: post.body.map(blockText).filter((text) => text.trim() !== "").join("\n\n"),
    video,
  };
  return JSON.stringify(posting).replaceAll("<", "\\u003c");
}
