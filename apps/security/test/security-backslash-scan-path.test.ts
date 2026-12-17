import { describe, expect, it } from "vitest";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";
describe("backslash scan path", () => {
  it("a backslash-separated manifest is still a manifest", () => {
    expect(surfacesOf("src\\package.json")).toContain("manifests");
    expect(surfacesOf("src/package.json")).toContain("manifests");
    expect(surfacesOf("src\\notes.txt")).toEqual([]);
  });
});
