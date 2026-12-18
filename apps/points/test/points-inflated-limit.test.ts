// spec/points/corrections.md, "Chunks are verified by digest, assembled only when complete, and applied only under the owner-reviewed digest"
import { brotliCompressSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inflated } from "../src/corrections/reviewed/bytes.ts";

describe("inflated output limit", () => {
  it("refuses output past a zero limit instead of returning the first byte", () => {
    expect(inflated(gzipSync("x"), "gzip", 0)).toBeNull();
    expect(inflated(brotliCompressSync("x"), "br", 0)).toBeNull();
  });

  it("keeps output at the limit and empty output at a zero limit", () => {
    expect(inflated(gzipSync("x"), "gzip", 1)).toEqual(new Uint8Array([120]));
    expect(inflated(gzipSync(""), "gzip", 0)).toEqual(new Uint8Array(0));
  });
});
