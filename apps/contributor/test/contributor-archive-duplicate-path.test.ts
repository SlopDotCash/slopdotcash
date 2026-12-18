// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";

describe("storedZip duplicate paths", () => {
  it("carries each path once, with the last bytes for that path", () => {
    const archive = storedZip([
      { path: "SKILL.md", bytes: new TextEncoder().encode("first-bytes") },
      { path: "notes.md", bytes: new TextEncoder().encode("notes") },
      { path: "SKILL.md", bytes: new TextEncoder().encode("last-bytes") },
    ]);
    const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    expect(view.getUint16(archive.length - 22 + 10, true)).toBe(2);
    const text = new TextDecoder().decode(archive);
    expect(text).toContain("last-bytes");
    expect(text).not.toContain("first-bytes");
  });
});
