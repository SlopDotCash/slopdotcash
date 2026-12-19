// spec/security/admission.md, "Synthesis decides the repository result and confirmed malice needs trusted evidence"
import { describe, expect, it } from "vitest";
import { dispositionProven } from "../src/admission/gates.ts";

describe("dispositionProven", () => {
  it("proves clean only from examined surfaces and run checks", () => {
    expect(dispositionProven("clean", false, ["complete"], ["passed"])).toBe(true);
    expect(dispositionProven("clean", false, ["complete", "complete"], ["passed", "flagged"])).toBe(true);
    expect(dispositionProven("clean", false, ["partial"], ["passed"])).toBe(false);
    expect(dispositionProven("clean", false, ["complete"], ["not-run"])).toBe(false);
    expect(dispositionProven("clean", true, ["complete"], ["passed"])).toBe(false);
  });

  it("does not prove clean from no surfaces or no checks", () => {
    expect(dispositionProven("clean", false, [], [])).toBe(false);
    expect(dispositionProven("clean", false, ["complete"], [])).toBe(false);
    expect(dispositionProven("clean", false, [], ["passed"])).toBe(false);
  });

  it("keeps the other dispositions as before", () => {
    expect(dispositionProven("malicious", true, [], [])).toBe(true);
    expect(dispositionProven("malicious", false, [], [])).toBe(false);
    expect(dispositionProven("incomplete", false, [], [])).toBe(true);
    expect(dispositionProven("incomplete", true, [], [])).toBe(false);
    expect(dispositionProven("unknown", false, ["complete"], ["passed"])).toBe(false);
  });
});
