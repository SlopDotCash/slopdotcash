import { describe, expect, it } from "vitest";
import { responseSignature } from "../src/value/proofs/encoding.ts";
describe("response signature circular", () => {
  it("a circular or BigInt response signs as null instead of throwing", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(responseSignature("/repos/o/r/issues/1", circular)).toBe(responseSignature("/repos/o/r/issues/1", null));
    expect(responseSignature("/repos/o/r/issues/1", { n: 1n })).toBe(responseSignature("/repos/o/r/issues/1", null));
    expect(responseSignature("/repos/o/r/issues/1", { ok: true })).not.toBe(responseSignature("/repos/o/r/issues/1", null));
  });
});
