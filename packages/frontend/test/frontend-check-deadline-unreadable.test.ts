// spec/slopbot/humanChecks.md, "Story: Ask for a hands-on check that only a person can do"
import { describe, expect, it } from "vitest";
import { past } from "../src/screens/checks/ChecksPage.tsx";
describe("check deadline unreadable", () => {
  it("an unreadable check deadline reads as lapsed, not open forever", () => {
    expect(past("soon")).toBe(true);
  });
  it("readable deadlines keep their reading", () => {
    expect(past(null)).toBe(false);
    expect(past("2000-01-01T00:00:00.000Z")).toBe(true);
    expect(past("2999-01-01T00:00:00.000Z")).toBe(false);
  });
});
