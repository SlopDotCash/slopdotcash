// spec/frontend/projectFeed.md, "A reply can be sent only with one to three hundred graphemes and at most three thousand bytes, and not while one is sending"; spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { blueskyOutcomeParameter, showsNothing } from "@repo/backend/client";
import type { BlueskyReturn } from "../../../gen/frontend__projectFeed.ts";

export type ReplyLength = { readonly graphemes: number; readonly bytes: number };

const otherLineEnds = String.fromCodePoint(0x0b, 0x0c, 0x85, 0x2028, 0x2029);
const lineEnds = new RegExp(`\\r\\n?|[${otherLineEnds}]`, "gu");
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const returns = new Map<string, BlueskyReturn>([
  ["connected", "ReturnConnected"],
  ["cancelled", "ReturnCancelled"],
  ["unsupported", "ReturnUnsupported"],
  ["failed", "ReturnFailed"],
]);

/** @throws {never} */
export function replyLength(text: string): ReplyLength {
  const sent = text.replace(lineEnds, "\n").replaceAll("\t", " ").trim();
  if (showsNothing(sent)) return { graphemes: 0, bytes: 0 };
  let count = 0;
  for (const _segment of graphemes.segment(sent)) count += 1;
  return { graphemes: count, bytes: new TextEncoder().encode(sent).length };
}

/** @throws {never} */
export function blueskyReturnOf(search: string): BlueskyReturn {
  const raw = new URLSearchParams(search.trim()).getAll(blueskyOutcomeParameter).map((value) => value.trim().toLowerCase()).find((value) => value !== "");
  if (raw === undefined) return "NoReturn";
  return returns.get(raw) ?? "ReturnFailed";
}
