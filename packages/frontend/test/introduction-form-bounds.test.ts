// spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"; spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"
import { describe, expect, it } from "vitest";
import { introductionReady } from "../src/screens/profiles/ProfilePage.tsx";

describe("introduction form bounds", () => {
  it("refuses an introduction the server bounds would reject", () => {
    expect(introductionReady("", "Staff Engineer", "We would love to talk about a role.")).toBe(false);
    expect(introductionReady("A", "Staff Engineer", "We would love to talk about a role.")).toBe(false);
    expect(introductionReady("Acme", "  ", "We would love to talk about a role.")).toBe(false);
    expect(introductionReady("Acme", "Staff Engineer", "short")).toBe(false);
    expect(introductionReady("Acme", "Staff Engineer", "          ")).toBe(false);
    expect(introductionReady("Acme", "Staff Engineer", "x".repeat(1001))).toBe(false);
  });

  it("accepts an introduction inside every bound, counting trimmed code points", () => {
    expect(introductionReady(" Acme ", " Staff Engineer ", "  We would love to talk.  ")).toBe(true);
    expect(introductionReady("Acme", "Staff Engineer", "1234567890")).toBe(true);
  });
});
