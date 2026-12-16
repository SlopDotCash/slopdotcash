// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";

const encoder = new TextEncoder();
const entry = (path: string, text: string) => ({ path, bytes: encoder.encode(text) });

describe("storedZip duplicate paths", () => {
  it("keeps one entry per path, with the last bytes winning", () => {
    const archive = storedZip([
      entry("skill/SKILL.md", "body"),
      entry("skill/PROVENANCE.json", "rendered"),
      entry("skill/PROVENANCE.json", "provenance"),
    ]);
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    const end = archive.length - 22;
    expect(view.getUint16(end + 10, true)).toBe(2);
    expect(archive).toEqual(
      storedZip([entry("skill/SKILL.md", "body"), entry("skill/PROVENANCE.json", "provenance")]),
    );
  });
});
