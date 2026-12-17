import { describe, expect, it } from "vitest";
import { transitionPaletteItems } from "../src/page/Build.tsx";

describe("transitionPaletteItems", () => {
  it("keeps same-named transitions from different states", () => {
    const items = transitionPaletteItems("spec/a.md", [
      { id: "e1", name: "submit", from: "draft", to: "sent" },
      { id: "e2", name: "submit", from: "sent", to: "done" },
    ], () => {});
    expect(items.map((item) => item.detail)).toEqual(["draft \u2192 sent", "sent \u2192 done"]);
  });
});
