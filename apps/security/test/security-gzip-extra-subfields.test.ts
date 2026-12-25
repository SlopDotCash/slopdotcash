// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { expandGzipInputs } from "../src/scanner/inspect/gzip.ts";

const withExtra = (extra: ReadonlyArray<number>): Uint8Array => {
  const member = gzipSync(Buffer.from("hello"));
  return new Uint8Array(
    Buffer.concat([
      member.subarray(0, 3),
      Buffer.from([4]),
      member.subarray(4, 10),
      Buffer.from([extra.length, 0]),
      Buffer.from(extra),
      member.subarray(10),
    ]),
  );
};

const expand = (extra: ReadonlyArray<number>) =>
  expandGzipInputs([{ path: "fixture/a.txt.gz", bytes: withExtra(extra) }], () => true);

describe('scanner gzip extra field (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("expands a member whose extra field is whole subfields", () => {
    for (const extra of [[], [0x42, 0x43, 6, 0, 1, 2, 3, 4, 5, 6], [0x42, 0x43, 0, 0, 0x49, 0x47, 2, 0, 7, 8]]) {
      const expanded = expand(extra);
      expect(expanded.gaps).toEqual([]);
      expect(expanded.derivedFiles).toHaveLength(1);
      expect(new TextDecoder().decode(expanded.derivedFiles[0]?.bytes)).toBe("hello");
    }
  });

  it("refuses a member whose extra field is not whole subfields", () => {
    for (const extra of [[0x41], [0x42, 0x43, 6], [0x42, 0x43, 100, 0, 1, 2], [0x42, 0x43, 0, 0, 0x49]]) {
      const expanded = expand(extra);
      expect(expanded.gaps).toHaveLength(1);
      expect(expanded.derivedFiles).toEqual([]);
    }
  });
});
