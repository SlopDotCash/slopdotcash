import { describe, expect, it } from "vitest";
import { metadataPayloadValid } from "../src/kernels/tokenExtensions.ts";

describe("metadataPayloadValid", () => {
  it('reads a long zero tail without exhausting the stack (spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership")', () => {
    const bytes = new Uint8Array(80 + 300_000);
    expect(metadataPayloadValid(bytes.subarray(0, 80))).toBe(true);
    expect(metadataPayloadValid(bytes)).toBe(true);
    bytes[bytes.length - 1] = 1;
    expect(metadataPayloadValid(bytes)).toBe(false);
  });
});
