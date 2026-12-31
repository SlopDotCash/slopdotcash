import assert from "node:assert/strict";
import test from "node:test";

import { sha256Hex } from "./async-sha256.mjs";

test("hashes a string as UTF-8", async () => {
  assert.equal(
    await sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("hashes bytes identically to the same string", async () => {
  assert.equal(await sha256Hex(new TextEncoder().encode("abc")), await sha256Hex("abc"));
});

test("hashes only the viewed bytes of a subarray", async () => {
  const padded = new TextEncoder().encode("xxabcyy");
  assert.equal(await sha256Hex(padded.subarray(2, 5)), await sha256Hex("abc"));
});
