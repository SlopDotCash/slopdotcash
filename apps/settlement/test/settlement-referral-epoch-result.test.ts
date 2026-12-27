import { expect, test } from "bun:test";
import { epochResult } from "../src/referrals/watchChecks.ts";

// The stored-epoch read is the watch's only view of the distributor's epoch
// state, and its sibling decoders refuse malformed answers outright
// (addressResult requires a 40-hex address, countResult a non-negative
// count). A root that is not a bytes32 digest, or a negative total the
// amount limbs would silently read as zero, is not an epoch the distributor
// could have stored and must not replay as one.
const root = `0x${"ab".repeat(32)}`;

test("a stored epoch with a digest root and non-negative total decodes", () => {
  expect(epochResult({ root, total: 5n, voided: false })).toEqual({ root, total: 5n, voided: false });
  expect(epochResult({ root: `0x${"AB".repeat(32)}`, total: 0n, voided: true })).toEqual({ root, total: 0n, voided: true });
});

test("a stored epoch whose root is not a bytes32 digest is refused", () => {
  for (const bad of ["banana", "0xabc", "ab".repeat(32), "", `0x${"ab".repeat(31)}`, `0x${"ab".repeat(33)}`])
    expect(epochResult({ root: bad, total: 5n, voided: false })).toBeUndefined();
});

test("a stored epoch with a negative total is refused", () => {
  for (const total of [-1n, -5n]) expect(epochResult({ root, total, voided: false })).toBeUndefined();
});
