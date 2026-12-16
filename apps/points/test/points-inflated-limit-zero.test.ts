import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inflated } from "../src/corrections/reviewed/bytes.ts";
describe("inflated limit", () => {
  it("a zero limit admits no byte and an unknown compression inflates nothing", () => {
    const packed = new Uint8Array(gzipSync(Buffer.from("x")));
    expect(inflated(packed, "gzip", 0)).toBeNull();
    expect(inflated(packed, "zip" as never, 10)).toBeNull();
    expect(inflated(packed, "gzip", -1)).toBeNull();
  });
  it("a limit that fits still inflates", () => {
    const packed = new Uint8Array(gzipSync(Buffer.from("x")));
    expect(inflated(packed, "gzip", 1)).toEqual(new Uint8Array([120]));
  });
});
