import { describe, expect, it } from "vitest";
import { noteAriaLabel } from "../src/page/Prototypes.tsx";

describe("noteAriaLabel", () => {
  it("distinguishes same-numbered notes when files are shown", () => {
    expect(noteAriaLabel(1, "home.tsx", true)).toBe("Note 1 in home.tsx");
    expect(noteAriaLabel(1, "settings.tsx", true)).toBe("Note 1 in settings.tsx");
  });
  it("keeps the short label in page scope", () => {
    expect(noteAriaLabel(2, "home.tsx", false)).toBe("Note 2");
  });
});
