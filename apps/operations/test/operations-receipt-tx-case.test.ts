// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { txAlreadyListed } from "../src/release/record/receipts.ts";

const citation = `spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"`;

describe("txAlreadyListed", () => {
  it(`lists a receipt transaction once in either hex case (${citation})`, () => {
    expect(txAlreadyListed(["0xabc"], "0xabc")).toBe(true);
    expect(txAlreadyListed(["0xabc"], "0XABC")).toBe(true);
    expect(txAlreadyListed(["0xabc"], "0xabd")).toBe(false);
    expect(txAlreadyListed(["AbC"], "aBc")).toBe(false);
  });
});
