import { describe, expect, it } from "vitest";
import { moveTarget } from "../src/page/Spec.tsx";

describe("moveTarget", () => {
  it("a pipe in a spec file name survives the menu value", () => {
    expect(moveTarget("spec|spec/a|b.md")).toEqual({ spec: "spec/a|b.md" });
    expect(moveTarget("story|spec/a|b.md#3")).toEqual({ uid: "spec/a|b.md#3", where: "after" });
  });
});
