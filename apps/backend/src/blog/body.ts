// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"; spec/backend/blog.md, "A post's address never changes once it has been published"; spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
import { type BlockFacts, type BlogText, type RangeBound, byteRange, fieldsVerdict, slugAllowed, titledText } from "../../gen/backend__blog.ts";
import type { BlogBlock, BlogPostFields } from "../client/blog.vibe";

export const slugPattern = /^[a-z0-9](?:[a-z0-9-]{1,78})[a-z0-9]$/u;
export const mediaIdPattern = /^[0-9a-f]{32}$/u;
export const xPostPattern = /^https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/[1-9]\d{0,19}$/u;
const languagePattern = /^[a-z0-9+#-]{0,24}$/u;
const rangePattern = /^bytes=(\d*)-(\d*)$/u;

/** @throws {never} */
export function validSlug(slug: string): boolean {
  return slugAllowed(slugPattern.test(slug), slug);
}

/** @throws {never} */
function textOf(text: string): BlogText {
  return { units: text.length, blank: text.trim() === "", nul: text.includes("\u0000") };
}

/** @throws {never} */
function factsOf(block: BlogBlock): BlockFacts {
  switch (block.kind) {
    case "paragraph":
      return { tag: "ParagraphBlock", text: textOf(block.text) };
    case "heading":
      return { tag: "HeadingBlock", text: textOf(block.text) };
    case "list":
      return { tag: "ListBlock", items: block.items.map(textOf) };
    case "quote":
      return { tag: "QuoteBlock", text: textOf(block.text), cite: textOf(block.cite) };
    case "code":
      return { tag: "CodeBlock", text: textOf(block.text), languageShaped: languagePattern.test(block.language) };
    case "image":
      return { tag: "ImageBlock", mediaShaped: mediaIdPattern.test(block.mediaId), alt: textOf(block.alt), caption: textOf(block.caption) };
    case "video":
      return { tag: "VideoBlock", mediaShaped: mediaIdPattern.test(block.mediaId), caption: textOf(block.caption) };
    case "xpost":
      return { tag: "XPostBlock", urlShaped: xPostPattern.test(block.url), author: textOf(block.author), text: textOf(block.text) };
    default: {
      const _exhaustive: never = block;
      return _exhaustive;
    }
  }
}

/** @throws {never} */
export function fieldsProblem(fields: BlogPostFields): string | undefined {
  const verdict = fieldsVerdict({
    slugShaped: slugPattern.test(fields.slug),
    slug: fields.slug,
    title: textOf(fields.title),
    summary: textOf(fields.summary),
    author: textOf(fields.authorName),
    cover: fields.coverMediaId === null ? { tag: "NoCover" } : { tag: "CoverNamed", shaped: mediaIdPattern.test(fields.coverMediaId) },
    body: fields.body.map(factsOf),
  });
  return verdict.tag === "FieldsInvalid" ? verdict.problem : undefined;
}

/** @throws {never} */
export function titled(fields: Pick<BlogPostFields, "title" | "summary">): boolean {
  return titledText(textOf(fields.title), textOf(fields.summary));
}

/** @throws {never} */
export function referencedMedia(fields: BlogPostFields): { readonly images: ReadonlyArray<string>; readonly videos: ReadonlyArray<string> } {
  const images = new Set<string>(fields.coverMediaId === null || !mediaIdPattern.test(fields.coverMediaId) ? [] : [fields.coverMediaId]);
  const videos = new Set<string>();
  for (const block of fields.body) {
    if (block.kind === "image" && mediaIdPattern.test(block.mediaId)) images.add(block.mediaId);
    if (block.kind === "video" && mediaIdPattern.test(block.mediaId)) videos.add(block.mediaId);
  }
  return { images: [...images], videos: [...videos] };
}

/** @throws {never} */
function boundOf(digits: string): RangeBound {
  return digits === "" ? { tag: "Unbounded" } : { tag: "At", at: Math.min(Number(digits), Number.MAX_SAFE_INTEGER) };
}

/** @throws {never} */
export function parsedRange(header: string | undefined, size: number): { readonly offset: number; readonly length: number } | "unsatisfiable" | undefined {
  const match = header === undefined ? null : rangePattern.exec(header.trim());
  if (match === null) return undefined;
  const [, first = "", last = ""] = match;
  const range = byteRange(boundOf(first), boundOf(last), size);
  if (range.tag === "Unsatisfiable") return "unsatisfiable";
  return range.tag === "Bytes" ? { offset: range.offset, length: range.length } : undefined;
}

/** @throws {never} */
export function escapedHtml(text: string): string {
  return text.replace(/[&<>"']/gu, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}
