import { describe, expect, it } from "vitest";
import { metadataPayloadValid } from "../src/kernels/tokenExtensions.ts";
describe("long metadata zero tail", () => {
  it("a long zero tail after the metadata fields is still valid", () => {
    expect(metadataPayloadValid(new Uint8Array(200_080))).toBe(true);
    const dirty = new Uint8Array(200_080);
    dirty[dirty.length - 1] = 1;
    expect(metadataPayloadValid(dirty)).toBe(false);
    expect(metadataPayloadValid(new Uint8Array(80))).toBe(true);
  });
});
