// @vitest-environment happy-dom
// spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"; spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { newPrizeFormKey } from "../src/screens/prizes/NewPrizePage.tsx";

describe("new prize form account", () => {
  it("remounts the form per account, so one sponsor's draft and request key never carry to the next (spec/frontend/composition.md, \"Account changes erase drafts and preserve every child invariant\")", () => {
    expect(newPrizeFormKey("7")).not.toBe(newPrizeFormKey("8"));
    expect(newPrizeFormKey("7")).not.toBe(newPrizeFormKey("signed-out"));
    expect(newPrizeFormKey("7")).toBe(newPrizeFormKey("7"));
  });
});
