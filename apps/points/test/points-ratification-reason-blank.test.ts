import { describe, expect, it } from "vitest";
import { validReason } from "../src/kernels/scoring/ratification.ts";
describe("ratification reason", () => {
  it("a blank reason is not a reason", () => {
    expect(validReason("            ")).toBe(false);
    expect(validReason("  short  ")).toBe(false);
  });
  it("a stated reason stands", () => {
    expect(validReason("this change is sound")).toBe(true);
  });
});
