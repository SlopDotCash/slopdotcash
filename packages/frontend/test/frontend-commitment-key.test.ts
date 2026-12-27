import { describe, expect, it } from "vitest";
import { commitmentKey } from "../src/screens/funding/awards/month.ts";

describe("commitmentKey", () => {
  it("keeps the project and period apart", () => {
    expect(commitmentKey("a:b", "2026-12")).not.toBe(commitmentKey("a", "b:2026-12"));
    expect(commitmentKey("eliza", "2026-12")).toContain("eliza:2026-12");
  });
});
