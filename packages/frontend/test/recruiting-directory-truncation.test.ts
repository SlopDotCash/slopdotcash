// spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"
import { describe, expect, it } from "vitest";
import { recruitingDirectoryLimit, recruitingDirectoryTruncated } from "../src/screens/public/RecruitingDirectoryPage.tsx";

describe("recruiting directory truncation notice", () => {
  it("stays quiet below the directory limit", () => {
    expect(recruitingDirectoryTruncated(0)).toBe(false);
    expect(recruitingDirectoryTruncated(recruitingDirectoryLimit - 1)).toBe(false);
  });

  it("warns when the directory answer reaches the limit", () => {
    expect(recruitingDirectoryLimit).toBe(200);
    expect(recruitingDirectoryTruncated(recruitingDirectoryLimit)).toBe(true);
  });
});
