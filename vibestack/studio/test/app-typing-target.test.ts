import { describe, expect, it } from "vitest";
import { isTypingTarget } from "../src/page/App.tsx";

describe("isTypingTarget", () => {
  it("counts contentEditable regions as typing", () => {
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
  it("keeps form controls typing and other elements not", () => {
    expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: false })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
