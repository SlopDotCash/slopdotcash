// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { Arbitrary, Schema } from "effect";
import { contract } from "vibestack/testing";
import { replyByteLimit, replyGraphemeLimit } from "../../gen/backend__blueskyReply.ts";
import { type ReplyText, replyTextOf } from "./replyText.ts";

const at = (...points: ReadonlyArray<number>) => String.fromCodePoint(...points);
const unsafe = new RegExp(`(?!\\n)\\p{Cc}|[\\p{Co}\\p{Cs}]|(?![${at(0x200c, 0x200d)}])\\p{Cf}`, "u");
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const family = at(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
const accepted = (text: string): ReplyText => ({ kind: "accepted", text });
const refused = (reason: "empty" | "tooLong" | "hidden"): ReplyText => ({ kind: "refused", reason });
const same = (left: ReplyText, right: ReplyText) => JSON.stringify(left) === JSON.stringify(right);

export const anAcceptedReplyIsTrimmedPlainTextWithinBothLimits = contract({
  input: Schema.String,
  run: (text: string) => replyTextOf(text),
  deterministic: true,
  invariant: (_text, shown) =>
    shown.kind === "refused" ||
    (shown.text === shown.text.trim() &&
      shown.text !== "" &&
      !unsafe.test(shown.text) &&
      new TextEncoder().encode(shown.text).length <= replyByteLimit &&
      [...segmenter.segment(shown.text)].length <= replyGraphemeLimit),
});

const cases: ReadonlyArray<readonly [unknown, ReplyText]> = [
  ["  a plain reply  ", accepted("a plain reply")],
  ["two\r\nlines\rhere", accepted("two\nlines\nhere")],
  [`line${at(0x2028)}break`, accepted("line\nbreak")],
  ["tab\there", accepted("tab here")],
  [`family ${family}`, accepted(`family ${family}`)],
  ["<b>markup</b> https://example.com @someone", accepted("<b>markup</b> https://example.com @someone")],
  ["a".repeat(replyGraphemeLimit), accepted("a".repeat(replyGraphemeLimit))],
  ["a".repeat(replyGraphemeLimit + 1), refused("tooLong")],
  [family.repeat(replyGraphemeLimit), refused("tooLong")],
  ["", refused("empty")],
  ["  \n\t ", refused("empty")],
  [at(0x200d), refused("empty")],
  [`${at(0x200c)} ${at(0x200d)}`, refused("empty")],
  [at(0x301, 0xfe0f), refused("empty")],
  [at(0x2800, 0x3164, 0xffa0, 0x115f, 0x1160), refused("empty")],
  [undefined, refused("empty")],
  [42, refused("empty")],
  [`safe${at(0x202e)}gnp.exe`, refused("hidden")],
  [`a${at(0x2066)}b${at(0x2069)}`, refused("hidden")],
  [`nul${at(0)}`, refused("hidden")],
  [`esc${at(0x1b)}[31m`, refused("hidden")],
  [`zero${at(0x200b)}width`, refused("hidden")],
  [`private${at(0xe000)}use`, refused("hidden")],
  [`lone${String.fromCharCode(0xd800)}surrogate`, refused("hidden")],
  [`z${at(0x301, 0x302, 0x303, 0x304, 0x305)}algo`, refused("hidden")],
  [`z${at(0x301, 0x302, 0x303, 0x304)}`, accepted(`z${at(0x301, 0x302, 0x303, 0x304)}`)],
];

export const aHiddenEmptyOrOverlongReplyIsRefusedAndNeverChanged = contract({
  input: Arbitrary.Constant(cases),
  run: (all) => all.map(([input]) => replyTextOf(input)),
  invariant: (all, outcomes) => all.every(([, expected], index) => { const outcome = outcomes[index]; return outcome !== undefined && same(outcome, expected); }),
});
