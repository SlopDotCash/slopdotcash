// spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence"
import { describe, expect, it } from "vitest";
import { dispositionProven } from "../src/admission/gates.ts";

describe("disposition spelling reading", () => {
  it("reads a capitalised or padded disposition and check state as themselves", () => {
    expect(dispositionProven("clean", false, ["complete"], ["passed"])).toBe(true);
    expect(dispositionProven(" Clean ", false, ["Complete"], ["passed"])).toBe(true);
    expect(dispositionProven("CLEAN", false, ["complete"], ["not_run"])).toBe(false);
    expect(dispositionProven("clean", false, ["complete"], ["Not-Run"])).toBe(false);
    expect(dispositionProven("Malicious", true, [], [])).toBe(true);
    expect(dispositionProven("incomplete", false, [], [])).toBe(true);
    expect(dispositionProven("unknown", false, ["complete"], ["passed"])).toBe(false);
    expect(dispositionProven("clean", true, ["complete"], ["passed"])).toBe(false);
  });
});
