// spec/points/corrections.md, "Chunks are verified by digest, assembled only when complete, and applied only under the owner-reviewed digest"
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inflated } from "../src/corrections/reviewed/bytes.ts";

describe("inflated", () => {
  const packed = gzipSync(Buffer.from("hello world hello"));

  it("inflates within a whole limit", () => {
    expect(inflated(packed, "gzip", 17)?.length).toBe(17);
    expect(inflated(packed, "gzip", 10)).toBeNull();
  });

  it("refuses a limit that is not a whole number instead of inflating unbounded", () => {
    expect(inflated(packed, "gzip", Number.NaN)).toBeNull();
    expect(inflated(packed, "gzip", Number.POSITIVE_INFINITY)).toBeNull();
    expect(inflated(packed, "gzip", 17.5)).toBeNull();
    expect(inflated(packed, "gzip", -1)).toBeNull();
  });
});
