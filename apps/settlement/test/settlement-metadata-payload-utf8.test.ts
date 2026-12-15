// spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership"
import { assert, describe, it } from "@effect/vitest";
import { metadataPayloadValid } from "../src/kernels/tokenExtensions.ts";

const field = (bytes: Uint8Array): Uint8Array => {
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length, true);
  out.set(bytes, 4);
  return out;
};

const payload = (name: Uint8Array): Uint8Array => {
  const encoder = new TextEncoder();
  const parts = [new Uint8Array(64), field(name), field(encoder.encode("SYM")), field(encoder.encode("https://x")), new Uint8Array(4)];
  const out = new Uint8Array(Math.max(72, parts.reduce((sum, part) => sum + part.length, 0)));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

describe("metadataPayloadValid string encoding", () => {
  it("refuses a metadata name that is not UTF-8", () => {
    assert.strictEqual(metadataPayloadValid(payload(new Uint8Array([0xff, 0xfe, 0x41]))), false);
    assert.strictEqual(metadataPayloadValid(payload(new Uint8Array([0xc0, 0xaf]))), false);
  });

  it("keeps a valid UTF-8 name", () => {
    assert.strictEqual(metadataPayloadValid(payload(new TextEncoder().encode("Tökén ✓"))), true);
  });
});
