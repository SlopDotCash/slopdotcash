import { describe, expect, it } from "vitest";
import { dispositionProven } from "../src/admission/gates.ts";
describe("clean disposition", () => {
  it("no surfaces or no checks proves no clean disposition", () => {
    expect(dispositionProven("clean", false, [], [])).toBe(false);
    expect(dispositionProven("clean", false, ["complete"], [])).toBe(false);
    expect(dispositionProven("clean", false, [], ["passed"])).toBe(false);
  });
  it("complete surfaces and run checks still prove clean", () => {
    expect(dispositionProven("clean", false, ["complete"], ["passed"])).toBe(true);
    expect(dispositionProven("clean", false, ["complete"], ["not-run"])).toBe(false);
  });
});
