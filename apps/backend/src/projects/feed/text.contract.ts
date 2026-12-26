// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { Arbitrary, Schema } from "effect";
import { contract } from "vibestack/testing";
import { feedTextLimit } from "../../../gen/backend__projectFeed.ts";
import { cleanText, handleOf, type Lines, unknownHandle } from "./text.ts";

const unsafe = /[\p{Cc}\p{Co}\p{Cs}]|(?![\u200c\u200d])\p{Cf}/u;
const unsafeButNewline = /(?!\n)[\p{Cc}\p{Co}\p{Cs}]|(?![\u200c\u200d])\p{Cf}/u;
const fiveMarks = /(?:\p{M}[\u200c\u200d]*){5}/u;
const doubledBlank = /[^\S\n]{2}|\n{3}/u;
const length = (text: string) => Array.from(text).length;

function exactly<I, O>(cases: ReadonlyArray<readonly [I, O]>, run: (input: I) => O) {
  return contract({
    input: Arbitrary.Constant(cases),
    run: (all) => all.map(([input]) => run(input)),
    invariant: (all, outcomes) => all.every(([, expected], index) => outcomes[index] === expected),
  });
}

const cleaned = (lines: Lines) =>
  contract({
    input: Schema.String,
    run: (text: string) => cleanText(text, lines),
    deterministic: true,
    idempotent: true,
    invariant: (_text, shown) =>
      !(lines === "joined" ? unsafe : unsafeButNewline).test(shown) && !fiveMarks.test(shown) && !doubledBlank.test(shown) && shown === shown.trim() && length(shown) <= feedTextLimit,
  });

export const aReplyIsOneCleanLineWithinTheLimit = cleaned("joined");

export const aPostKeepsItsParagraphsAndNothingHidden = cleaned("kept");

export const hiddenAndDirectionCharactersAreRemoved = exactly<readonly [unknown, Lines], string>([
  [["plain reply", "joined"], "plain reply"],
  [["  two\n\nlines\tand   gaps  ", "joined"], "two lines and gaps"],
  [["  two \r\n\r\n\r\n\r\n lines ", "kept"], "two\n\nlines"],
  [["line\u2028break\u0085here", "kept"], "line\nbreak\nhere"],
  [["safe\u202egnp.exe", "joined"], "safegnp.exe"],
  [["a\u2066b\u2069c\u200ed\u200fe\u061cf", "joined"], "abcdef"],
  [["nul\u0000bell\u0007esc\u001b[31m", "joined"], "nulbellesc[31m"],
  [["zero\u200bwidth\ufeffjoin\u2060ed\u00ad", "joined"], "zerowidthjoined"],
  [["tag\u{e0041}\u{e0042}s", "joined"], "tags"],
  [["private\ue000use\u{f0000}", "joined"], "privateuse"],
  [["lone\ud800surrogate", "joined"], "lonesurrogate"],
  [["family \u{1f468}\u200d\u{1f469}\u200d\u{1f467}", "joined"], "family \u{1f468}\u200d\u{1f469}\u200d\u{1f467}"],
  [["z\u0301\u0302\u0303\u0304\u0305\u0306\u0307algo", "joined"], "z\u0301\u0302\u0303\u0304algo"],
  [["z\u0301\u200d\u0302\u200d\u0303\u200d\u0304\u200d\u0305\u200d\u0306algo", "joined"], "z\u0301\u200d\u0302\u200d\u0303\u200d\u0304algo"],
  [["z\u0301\u200d\u200d\u0302\u200d\u200d\u0303\u200d\u200d\u0304\u200d\u200d\u0305\u200d\u200d\u0306algo", "joined"], "z\u0301\u200d\u200d\u0302\u200d\u200d\u0303\u200d\u200d\u0304algo"],
  [["z\u0301\u200d\u0302\u200d\u0303\u200d\u0304\u0305algo", "joined"], "z\u0301\u200d\u0302\u200d\u0303\u200d\u0304algo"],
  [["\u0628\u064e\u200c\u064e\u0628", "joined"], "\u0628\u064e\u200c\u064e\u0628"],
  [["z\u0301\u200d\u0302a", "joined"], "z\u0301\u200d\u0302a"],
  [["z\u0301\u200d\u0302\u200d\u0303\u200d\u0304a", "joined"], "z\u0301\u200d\u0302\u200d\u0303\u200d\u0304a"],
  [["z\u0301\u0302\u0303\u0304\u200d\u{1f469}", "joined"], "z\u0301\u0302\u0303\u0304\u200d\u{1f469}"],
  [["z\u0301\u200d\u0302\u200d\u0303\u200d\u0304\u200d\u0305\u200d\u{1f469}", "joined"], "z\u0301\u200d\u0302\u200d\u0303\u200d\u0304\u200d\u{1f469}"],
  [["<script>alert(1)</script>", "joined"], "<script>alert(1)</script>"],
  [["a".repeat(feedTextLimit), "joined"], "a".repeat(feedTextLimit)],
  [["a".repeat(feedTextLimit + 1), "joined"], `${"a".repeat(feedTextLimit - 1)}\u2026`],
  [["a".repeat(feedTextLimit - 2) + "\u{1f1fa}\u{1f1f8}b", "joined"], `${"a".repeat(feedTextLimit - 2)}\u2026`],
  [["a".repeat(feedTextLimit - 3) + "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}b", "joined"], `${"a".repeat(feedTextLimit - 3)}\u2026`],
  [["a".repeat(feedTextLimit - 3) + "\u{1f1fa}\u{1f1f8}bb", "joined"], `${"a".repeat(feedTextLimit - 3)}\u{1f1fa}\u{1f1f8}\u2026`],
  [["", "joined"], ""],
  [[" \u200b\u202e ", "joined"], ""],
  [["\u200d", "joined"], ""],
  [["\u200c \u200d", "kept"], ""],
  [["\u0301\ufe0f", "joined"], ""],
  [["\u2800\u3164\uffa0\u115f\u1160", "kept"], ""],
  [[undefined, "joined"], ""],
  [[42, "kept"], ""],
], ([input, lines]) => cleanText(input, lines));

export const onlyAPlainDomainNameIsShownAsAHandle = exactly<unknown, string>([
  ["charter.slop.cash", "charter.slop.cash"],
  ["someone-1.bsky.social", "someone-1.bsky.social"],
  ["handle.invalid", unknownHandle],
  ["Upper.Case.Example", unknownHandle],
  ["no-dot", unknownHandle],
  ["evil\u202e.example", unknownHandle],
  ["<b>.example", unknownHandle],
  ["a b.example", unknownHandle],
  [`${"a".repeat(64)}.example`, unknownHandle],
  [`${"a.".repeat(127)}com`, unknownHandle],
  ["", unknownHandle],
  [undefined, unknownHandle],
  [7, unknownHandle],
], handleOf);
