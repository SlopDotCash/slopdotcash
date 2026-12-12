import { describe, expect, it } from "vitest";
import { plainText, scanSpec } from "../../scan.ts";

describe("plainText", () => {
  it("strips a leading BOM so the first story heading is scanned", () => {
    expect(scanSpec(plainText("spec.md", "\uFEFF## Story\n\nprose")).map((line) => line.kind)).toEqual(["story", "prose", "prose"]);
  });

  it("strips a leading BOM so a first Quint fence opens", () => {
    expect(scanSpec(plainText("spec.md", "\uFEFF```quint\npure val x = 1\n```")).map((line) => line.kind)).toEqual(["open quint", "quint", "close"]);
  });
  it("classifies a BOM first line from raw text, keeping the line unchanged", () => {
    expect(scanSpec("\uFEFF## Story\n\nprose")).toEqual([
      { text: "\uFEFF## Story", kind: "story" },
      { text: "", kind: "prose" },
      { text: "prose", kind: "prose" },
    ]);
    expect(scanSpec("\uFEFF```quint\npure val x = 1\n```").map((line) => line.kind)).toEqual(["open quint", "quint", "close"]);
  });
});
