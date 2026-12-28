// spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"
import { describe, expect, it } from "vitest";
import { recruitingDirectoryLimit, recruitingDirectoryAtLimit } from "../src/screens/public/RecruitingDirectoryPage.tsx";

describe("recruiting directory truncation notice", () => {
  it("stays quiet below the directory limit", () => {
    expect(recruitingDirectoryAtLimit(0)).toBe(false);
    expect(recruitingDirectoryAtLimit(recruitingDirectoryLimit - 1)).toBe(false);
  });

  it("warns when the directory answer reaches the limit, where earlier members may be omitted", () => {
    expect(recruitingDirectoryLimit).toBe(200);
    expect(recruitingDirectoryAtLimit(recruitingDirectoryLimit)).toBe(true);
  });
});
