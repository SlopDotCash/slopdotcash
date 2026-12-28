// spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in on account settings"; spec/backend/recruitingOptIn.md, "Recruiting opt-in starts off by default and never exposes a member's email"
import { describe, expect, it } from "vitest";
import { recruitingListsReady } from "../src/screens/account/RecruitingOptIn.tsx";

const languages = (count: number) => Array.from({ length: count }, (_, index) => `Lang${index}`).join(", ");
const projects = (count: number) => Array.from({ length: count }, (_, index) => `project-${index}`).join(", ");

describe("recruiting opt-in list bounds", () => {
  it("refuses lists past the opt-in bounds or outside the entry shapes", () => {
    expect(recruitingListsReady(languages(11), "slop")).toBe(false);
    expect(recruitingListsReady("Rust", projects(21))).toBe(false);
    expect(recruitingListsReady(".NET", "slop")).toBe(false);
    expect(recruitingListsReady("Rust", "not a slug!")).toBe(false);
  });

  it("accepts lists at the bounds and counts duplicates once", () => {
    expect(recruitingListsReady(languages(10), projects(20))).toBe(true);
    expect(recruitingListsReady("Rust, rust, RUST", "Slop, slop")).toBe(true);
    expect(recruitingListsReady("", "")).toBe(true);
  });
});
