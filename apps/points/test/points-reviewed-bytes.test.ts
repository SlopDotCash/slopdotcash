// spec/points/corrections.md, "Chunks are verified by digest, assembled only when complete, and applied only under the owner-reviewed digest"
import { brotliCompressSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { base64Bytes, inflated, openedFrame, sameBytes, sealedFrame } from "../src/corrections/reviewed/bytes.ts";

describe("reviewed packet frame and base64 integrity", () => {
  const key = new Uint8Array(32).fill(7);
  const nonce = new Uint8Array(12).fill(9);

  it("round-trips a valid sealed frame including empty plaintext", () => {
    const plain = new TextEncoder().encode("reviewed-chunk");
    const frame = sealedFrame(key, nonce, "aad-1", plain);
    const opened = openedFrame(key, nonce, "aad-1", frame);
    expect(opened).not.toBeNull();
    expect(sameBytes(opened!, plain)).toBe(true);

    const emptyFrame = sealedFrame(key, nonce, "aad-1", new Uint8Array(0));
    expect(emptyFrame.length).toBe(28);
    const openedEmpty = openedFrame(key, nonce, "aad-1", emptyFrame);
    expect(openedEmpty).not.toBeNull();
    expect(openedEmpty!.length).toBe(0);
  });

  it("rejects frames whose 12-byte nonce prefix does not match the expected nonce", () => {
    const frame = sealedFrame(key, nonce, "aad-1", new TextEncoder().encode("hello"));
    const tampered = frame.slice();
    tampered[0] ^= 0xff;
    expect(openedFrame(key, nonce, "aad-1", tampered)).toBeNull();
  });

  it("rejects truncated frames shorter than nonce + auth tag (28 bytes)", () => {
    const frame = sealedFrame(key, nonce, "aad-1", new Uint8Array(0));
    expect(openedFrame(key, nonce, "aad-1", frame.subarray(0, 27))).toBeNull();
    expect(openedFrame(key, nonce, "aad-1", new Uint8Array(16))).toBeNull();
  });

  it("rejects non-canonical base64 with non-zero trailing padding bits", () => {
    expect(base64Bytes("AA==")).not.toBeNull();
    expect(base64Bytes("")).not.toBeNull();
    expect(base64Bytes("AB==")).toBeNull();
    expect(base64Bytes("AAB=")).toBeNull();
  });

  it("refuses inflated content past a zero or negative limit instead of returning one byte", () => {
    expect(inflated(gzipSync("x"), "gzip", 0)).toBeNull();
    expect(inflated(brotliCompressSync("x"), "br", -1)).toBeNull();
    expect(inflated(gzipSync(""), "gzip", 0)).toEqual(new Uint8Array(0));
    expect(inflated(gzipSync("x"), "gzip", 1)).toEqual(new Uint8Array([120]));
  });
});
