// spec/points/corrections.md, "Chunks are verified by digest, assembled only when complete, and applied only under the owner-reviewed digest"
import { describe, expect, it } from "vitest";
import { packetNonce, sameBytes } from "../src/corrections/reviewed/bytes.ts";

describe("packetNonce field boundaries", () => {
  it("does not derive the same nonce when a NUL shifts between aad and digest", () => {
    const key = new Uint8Array(32).fill(7);
    const left = packetNonce(key, "a\u0000b", "c");
    const right = packetNonce(key, "a", "b\u0000c");
    expect(sameBytes(left, right)).toBe(false);
    expect(sameBytes(left, packetNonce(key, "a\u0000b", "c"))).toBe(true);
  });
});
