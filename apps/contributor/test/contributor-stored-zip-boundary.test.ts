// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";

describe("storedZip", () => {
  it("stores an entry under its path", () => {
    const archive = storedZip([{ path: "skill/SKILL.md", bytes: new Uint8Array([1, 2, 3]) }]);
    expect([...archive.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(archive[26] | (archive[27] << 8)).toBe("skill/SKILL.md".length);
  });

  it("refuses an entry whose name length wraps the two-byte field", () => {
    expect(() => storedZip([{ path: "a".repeat(70000), bytes: new Uint8Array([1]) }])).toThrow(RangeError);
    expect(() => storedZip(Array.from({ length: 65536 }, (_, index) => ({ path: `skill/${index}`, bytes: new Uint8Array(0) })))).toThrow(RangeError);
  });
});
