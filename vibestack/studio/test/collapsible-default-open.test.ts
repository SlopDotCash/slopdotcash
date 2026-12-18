import { describe, expect, it } from "vitest";
import { nextCollapsibleOpen } from "../src/page/text.tsx";

describe("nextCollapsibleOpen", () => {
  it("follows a changed defaultOpen", () => {
    expect(nextCollapsibleOpen(true, false, true)).toBe(false);
    expect(nextCollapsibleOpen(false, true, false)).toBe(true);
  });
  it("keeps the user's toggle while the default is unchanged", () => {
    expect(nextCollapsibleOpen(true, true, false)).toBe(false);
    expect(nextCollapsibleOpen(false, false, true)).toBe(true);
  });
});
