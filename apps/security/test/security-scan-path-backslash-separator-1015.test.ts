// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { bulkClass, knownScanPath, startsByItself, surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe("scan path separator reading", () => {
  it("classifies a backslash path like the same slash path", () => {
    expect(surfacesOf("pkg\\yarn.lock")).toEqual(["dependencies", "source"]);
    expect(surfacesOf("pkg\\package.json")).toEqual(["manifests", "source"]);
    expect(knownScanPath("pkg\\yarn.lock")).toBe(true);
    expect(startsByItself("tools\\.husky\\pre-commit")).toBe(true);
    expect(bulkClass("vendor\\data.json", ["source"] as const)).toBe("vendored");
    expect(surfacesOf("pkg/yarn.lock")).toEqual(["dependencies", "source"]);
    expect(surfacesOf("src/helper.ts")).toEqual(["source"]);
  });
});
