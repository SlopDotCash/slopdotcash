// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { feedTextLimit } from "../../../gen/backend__projectFeed.ts";
import { showsNothing } from "../../client/visibleText.ts";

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
const markRun = /\p{M}(?:[\u200c\u200d]*\p{M})*/gu;
const markChar = /\p{M}/u;
const handleShape = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const longestHandle = 253;
const cut = "\u2026";
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** @throws {never} */
export function cleanText(input: unknown, lines: Lines): string {
  if (typeof input !== "string") return "";
  const visible = input
    .replace(lineBreaks, "\n")
    .replace(hidden, (found) => (joiners.test(found) ? found : found === "\t" ? " " : ""))
    .replace(markRun, (run) => {
      if ([...run].filter((char) => markChar.test(char)).length <= 4) return run;
      // Cap at four marks, keeping the joiners between the marks that survive.
      let kept = "";
      let seen = 0;
      for (const char of run) {
        if (markChar.test(char)) {
          seen += 1;
          if (seen > 4) break;
          kept += char;
        } else if (seen < 4) kept += char;
      }
      return kept;
    })
    .replace(stackedMarks, "$1");
  const spaced = lines === "joined" ? visible.replace(anyBlank, " ") : visible.replace(blanks, " ").replace(edgeBlanks, "").replace(paragraphGaps, "\n\n");
  const trimmed = spaced.trim();
  if (showsNothing(trimmed)) return "";
  if (Array.from(trimmed).length <= feedTextLimit) return trimmed;
  let kept = "";
  let used = 0;
  for (const { segment } of graphemes.segment(trimmed)) {
    const width = Array.from(segment).length;
    if (used + width > feedTextLimit - 1) break;
    kept += segment;
    used += width;
  }
  return `${kept.trimEnd()}${cut}`;
}

/** @throws {never} */
export function handleOf(input: unknown): string {
  return typeof input === "string" && input.length <= longestHandle && handleShape.test(input) && input !== "handle.invalid" ? input : unknownHandle;
}
