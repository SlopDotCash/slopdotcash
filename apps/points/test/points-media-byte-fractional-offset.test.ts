import { describe, expect, it } from "vitest";
import { be16, be32, byteAt, le16, le32 } from "../src/collect/evidence/media.ts";
describe("media byte offset", () => {
  it("a fractional offset reads no byte", () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(byteAt(bytes, 0.5)).toBe(-1);
    expect(be16(bytes, 0.5)).toBe(-1);
    expect(le16(bytes, 0.5)).toBe(-1);
    expect(be32(bytes, 0.5)).toBe(-1);
    expect(le32(bytes, Number.NaN)).toBe(-1);
  });
  it("a whole offset keeps its bytes", () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    expect(byteAt(bytes, 1)).toBe(2);
    expect(be16(bytes, 0)).toBe(258);
    expect(le32(bytes, 0)).toBe(67305985);
  });
});
