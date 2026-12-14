// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { replyTextAccepted } from "../../gen/backend__blueskyReply.ts";
import { showsNothing } from "../client/visibleText.ts";

export type ReplyTextRefusal = "empty" | "tooLong" | "hidden";

export type ReplyText = { readonly kind: "accepted"; readonly text: string } | { readonly kind: "refused"; readonly reason: ReplyTextRefusal };

const otherLineEnds = String.fromCodePoint(0x0b, 0x0c, 0x85, 0x2028, 0x2029);
const joiners = String.fromCodePoint(0x200c, 0x200d);
const lineEnds = new RegExp(`\\r\\n?|[${otherLineEnds}]`, "gu");
const hidden = new RegExp(`(?!\\n)\\p{Cc}|[\\p{Co}\\p{Cs}]|(?![${joiners}])\\p{Cf}`, "u");
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** @throws {never} */
function graphemeCount(text: string): number {
  if (showsNothing(text)) return 0;
  let count = 0;
  for (const _segment of graphemes.segment(text)) count += 1;
  return count;
}

/** @throws {never} */
export function replyTextOf(input: unknown): ReplyText {
  if (typeof input !== "string") return { kind: "refused", reason: "empty" };
  const text = input.replace(lineEnds, "\n").replaceAll("\t", " ").trim();
  if (text.length > 3000) {
    if (showsNothing(text)) return { kind: "refused", reason: "empty" };
    return { kind: "refused", reason: hidden.test(text) ? "hidden" : "tooLong" };
  }
  const length = graphemeCount(text);
  const bytes = new TextEncoder().encode(text).length;
  const concealed = hidden.test(text);
  if (replyTextAccepted(length, bytes, concealed)) return { kind: "accepted", text };
  if (length === 0) return { kind: "refused", reason: "empty" };
  return { kind: "refused", reason: concealed ? "hidden" : "tooLong" };
}
