// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { feedTextLimit } from "../../../gen/backend__projectFeed.ts";

export type Lines = "kept" | "joined";

export const unknownHandle = "someone";

const lineBreaks = /\r\n?|[\n\v\f\u0085\u2028\u2029]/gu;
const hidden = /[\p{Cf}\p{Co}\p{Cs}]|(?!\n)\p{Cc}/gu;
const joiners = /[\u200c\u200d]/u;
const blanks = /[^\S\n]+/gu;
const anyBlank = /\s+/gu;
const edgeBlanks = /^ | $/gmu;
const paragraphGaps = /\n{3,}/gu;
const stackedMarks = /(\p{M}{4})\p{M}+/gu;
const handleShape = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const nothingVisible = /^(?:[\p{M}\u2800\u3164\uffa0\s]|\u200c|\u200d|\u115f|\u1160)*$/u;
const longestHandle = 253;
const cut = "\u2026";

/** @throws {never} */
export function cleanText(input: unknown, lines: Lines): string {
  if (typeof input !== "string") return "";
  const visible = input
    .replace(lineBreaks, "\n")
    .replace(hidden, (found) => (joiners.test(found) ? found : found === "\t" ? " " : ""))
    .replace(stackedMarks, "$1");
  const spaced = lines === "joined" ? visible.replace(anyBlank, " ") : visible.replace(blanks, " ").replace(edgeBlanks, "").replace(paragraphGaps, "\n\n");
  const trimmed = spaced.trim();
  if (nothingVisible.test(trimmed)) return "";
  const characters = Array.from(trimmed);
  return characters.length <= feedTextLimit ? characters.join("") : `${characters.slice(0, feedTextLimit - 1).join("").trimEnd()}${cut}`;
}

/** @throws {never} */
export function handleOf(input: unknown): string {
  return typeof input === "string" && input.length <= longestHandle && handleShape.test(input) && input !== "handle.invalid" ? input : unknownHandle;
}
