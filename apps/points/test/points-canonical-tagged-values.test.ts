import { describe, expect, it } from "vitest";
import { revivedFromParts, writtenInParts } from "../src/collect/base/canonical.ts";

describe("canonical tagged values", () => {
  it("a malformed tagged value does not revive as a different value", () => {
    expect(() => revivedFromParts({ $bytes: [256] }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: [-1] }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: [1.5] }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: "ab" }, [])).toThrow();
    expect(() => revivedFromParts({ $bigint: "" }, [])).toThrow();
    expect(() => revivedFromParts({ $bigint: "0x10" }, [])).toThrow();
    expect(() => revivedFromParts({ $bigint: [] }, [])).toThrow();
    expect(() => revivedFromParts({ $undefined: false }, [])).toThrow();
  });

  it("tagged values revive exactly as written", () => {
    const parts: string[] = [];
    const root: unknown = JSON.parse(
      writtenInParts({ bytes: new Uint8Array([0, 255]), count: -12n, missing: [undefined] }, (part) => parts.push(part)),
    );
    const revived = revivedFromParts(root, parts.map((part) => JSON.parse(part) as unknown)) as {
      bytes: Uint8Array;
      count: bigint;
      missing: unknown[];
    };
    expect(revived.bytes).toEqual(new Uint8Array([0, 255]));
    expect(revived.count).toBe(-12n);
    expect(revived.missing).toEqual([undefined]);
  });
});
