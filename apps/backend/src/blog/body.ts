// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"; spec/backend/blog.md, "A post's address never changes once it has been published"
import type { BlogBlock, BlogPostFields } from "../client/blog.vibe";

export const slugPattern = /^[a-z0-9](?:[a-z0-9-]{1,78})[a-z0-9]$/u;
export const mediaIdPattern = /^[0-9a-f]{32}$/u;
export const xPostPattern = /^https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/[1-9]\d{0,19}$/u;

const limits = { title: 160, summary: 300, author: 80, text: 6000, items: 60, item: 1000, cite: 200, language: 24, caption: 300, alt: 300 } as const;

/** @throws {never} */
export function validSlug(slug: string): boolean {
  return slug !== "manage" && slugPattern.test(slug);
}

/** @throws {never} */
function within(text: string, limit: number): boolean {
  return text.length <= limit && !text.includes("\u0000");
}

/** @throws {never} */
function blockProblem(block: BlogBlock): string | undefined {
  switch (block.kind) {
    case "paragraph":
      return block.text.trim() === "" || !within(block.text, limits.text) ? "A paragraph needs 1 to 6000 characters." : undefined;
    case "heading":
      return block.text.trim() === "" || !within(block.text, limits.title) ? "A heading needs 1 to 160 characters." : undefined;
    case "list":
      return block.items.length === 0 || block.items.length > limits.items || block.items.some((item) => item.trim() === "" || !within(item, limits.item))
        ? "A list needs 1 to 60 items of 1 to 1000 characters."
        : undefined;
    case "quote":
      return block.text.trim() === "" || !within(block.text, limits.text) || !within(block.cite, limits.cite) ? "A quote needs its text, and a source of at most 200 characters." : undefined;
    case "code":
      return block.text === "" || !within(block.text, limits.text) || !/^[a-z0-9+#-]{0,24}$/u.test(block.language) ? "A code block needs its code and a short language name." : undefined;
    case "image":
      return !mediaIdPattern.test(block.mediaId) || block.alt.trim() === "" || !within(block.alt, limits.alt) || !within(block.caption, limits.caption)
        ? "An image needs an uploaded image and its alt text."
        : undefined;
    case "video":
      return !mediaIdPattern.test(block.mediaId) || !within(block.caption, limits.caption) ? "A video block needs an uploaded video." : undefined;
    case "xpost":
      return !xPostPattern.test(block.url) || block.author.trim() === "" || !within(block.author, limits.cite) || !within(block.text, limits.text)
        ? "An X post needs its x.com status address, its author and its text."
        : undefined;
    default: {
      const _exhaustive: never = block;
      return _exhaustive;
    }
  }
}

/** @throws {never} */
export function fieldsProblem(fields: BlogPostFields, maxBlocks: number): string | undefined {
  if (!validSlug(fields.slug)) return "The slug must be 3 to 80 lowercase letters, digits and hyphens, and not manage.";
  if (!within(fields.title, limits.title)) return "The title must be at most 160 characters.";
  if (!within(fields.summary, limits.summary)) return "The summary must be at most 300 characters.";
  if (fields.authorName.trim() === "" || !within(fields.authorName, limits.author)) return "The author name must be 1 to 80 characters.";
  if (fields.coverMediaId !== null && !mediaIdPattern.test(fields.coverMediaId)) return "The cover must be an uploaded image.";
  if (fields.body.length > maxBlocks) return `A post has at most ${maxBlocks} blocks.`;
  for (const block of fields.body) {
    const problem = blockProblem(block);
    if (problem !== undefined) return problem;
  }
  return undefined;
}

/** @throws {never} */
export function titled(fields: Pick<BlogPostFields, "title" | "summary">): boolean {
  return fields.title.trim() !== "" && fields.summary.trim() !== "";
}

/** @throws {never} */
export function referencedMedia(fields: BlogPostFields): { readonly images: ReadonlyArray<string>; readonly videos: ReadonlyArray<string> } {
  const images = new Set<string>(fields.coverMediaId === null ? [] : [fields.coverMediaId]);
  const videos = new Set<string>();
  for (const block of fields.body) {
    if (block.kind === "image") images.add(block.mediaId);
    if (block.kind === "video") videos.add(block.mediaId);
  }
  return { images: [...images], videos: [...videos] };
}

/** @throws {never} */
export function partsFor(sizeBytes: number, partBytes: number): number {
  return Math.ceil(sizeBytes / partBytes);
}

/** @throws {never} */
export function expectedPartBytes(sizeBytes: number, partBytes: number, partNumber: number): number {
  const parts = partsFor(sizeBytes, partBytes);
  return partNumber < parts ? partBytes : sizeBytes - partBytes * (parts - 1);
}

/** @throws {never} */
export function parsedRange(header: string | undefined, size: number, cap: number): { readonly offset: number; readonly length: number } | "unsatisfiable" | undefined {
  if (header === undefined) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/u.exec(header.trim());
  if (match === null) return undefined;
  const [, startText = "", endText = ""] = match;
  if (startText === "" && endText === "") return undefined;
  if (startText === "") {
    const suffix = Math.min(Number(endText), size);
    if (suffix <= 0) return "unsatisfiable";
    return { offset: size - suffix, length: Math.min(suffix, cap) };
  }
  const start = Number(startText);
  if (!Number.isSafeInteger(start) || start >= size) return "unsatisfiable";
  const end = endText === "" ? size - 1 : Math.min(Number(endText), size - 1);
  if (!Number.isSafeInteger(end) || end < start) return "unsatisfiable";
  return { offset: start, length: Math.min(end - start + 1, cap) };
}

/** @throws {never} */
export function escapedHtml(text: string): string {
  return text.replace(/[&<>"']/gu, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}
