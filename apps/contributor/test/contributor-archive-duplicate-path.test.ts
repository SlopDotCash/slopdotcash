// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("contributor skill archive", () => {
  it("one archive path is archived once, with its last bytes", () => {
    const zip = storedZip([
      { path: "skill/PROVENANCE.json", bytes: bytes("stale") },
      { path: "skill/SKILL.md", bytes: bytes("body") },
      { path: "skill/PROVENANCE.json", bytes: bytes("fresh") },
    ]);
    const text = String.fromCharCode(...zip);
    expect(text.split("skill/PROVENANCE.json")).toHaveLength(3);
    expect(text).toContain("fresh");
    expect(text).not.toContain("stale");
  });
});
