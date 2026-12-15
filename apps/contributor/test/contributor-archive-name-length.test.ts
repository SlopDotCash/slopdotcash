// spec/contributor/skillRendering.md, "Rendering depends only on the template commit and the approved revision"
import { describe, expect, it } from "vitest";
import { storedZip } from "../src/render/archive.ts";

describe("storedZip entry names", () => {
  it("refuses a name whose byte length overflows the zip header field", () => {
    expect(() => storedZip([{ path: "a".repeat(65_536), bytes: new Uint8Array(0) }])).toThrow(RangeError);
    expect(() => storedZip([{ path: "é".repeat(32_768), bytes: new Uint8Array(0) }])).toThrow(RangeError);
  });

  it("keeps an ordinary entry", () => {
    const archive = storedZip([{ path: "SKILL.md", bytes: new TextEncoder().encode("hi") }]);
    expect(archive.length).toBeGreaterThan(0);
  });
});
