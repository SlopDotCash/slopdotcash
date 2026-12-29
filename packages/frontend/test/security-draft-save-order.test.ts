// spec/frontend/drafts.md, "Submitted report text is kept only while its submission can still be sent and is erased on sign-out"
import { describe, expect, it } from "vitest";
import { draftSavedAfter } from "../src/screens/security/program/summary.ts";

describe("security draft save order", () => {
  it("ignores a stale failure that resolves after the latest save succeeded", () => {
    expect(draftSavedAfter(1, 2, false, true)).toBe(true);
  });

  it("ignores a stale success that resolves after the latest save failed", () => {
    expect(draftSavedAfter(1, 2, true, false)).toBe(false);
  });

  it("shows the latest save result", () => {
    expect(draftSavedAfter(2, 2, false, true)).toBe(false);
    expect(draftSavedAfter(2, 2, true, false)).toBe(true);
  });
});
