import { describe, expect, it } from "vitest";
import { storyTocLabel } from "../src/page/Rail.tsx";

describe("storyTocLabel", () => {
  it("drops the prefix however it was capitalised", () => {
    expect(storyTocLabel("story: Pay in full")).toBe("Pay in full");
    expect(storyTocLabel("STORY: Pay in full")).toBe("Pay in full");
  });
  it("still labels an untitled story", () => {
    expect(storyTocLabel("Story: ")).toBe("Untitled");
  });
});
