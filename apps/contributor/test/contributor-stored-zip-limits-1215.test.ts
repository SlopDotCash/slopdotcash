// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";

const empty = new Uint8Array(0);

describe("storedZip limits", () => {
  it("writes an ordinary archive as before", () => {
    const archive = storedZip([{ path: "skill/SKILL.md", bytes: new TextEncoder().encode("hi") }]);
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    expect(view.getUint16(archive.length - 22 + 10, true)).toBe(1);
  });

  it("refuses more entries than the end record can count instead of wrapping the count", () => {
    const entries = Array.from({ length: 0x10000 }, (_, index) => ({ path: `skill/${index}.md`, bytes: empty }));
    expect(() => storedZip(entries)).toThrow(RangeError);
  });

  it("refuses an entry name longer than its length field instead of wrapping it", () => {
    expect(() => storedZip([{ path: `skill/${"a".repeat(0x10000)}`, bytes: empty }])).toThrow(RangeError);
  });
});
