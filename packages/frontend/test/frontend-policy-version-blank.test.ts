// spec/security/evidence.md, "Successful admission stays permanent and ordinary evidence waits ninety days"
import { describe, expect, it } from "vitest";
import { policyVersionOf } from "../src/screens/admin/VettingEvidencePage.tsx";
describe("policy version blank", () => {
  it("a blank run policy version falls back to the overview version", () => {
    expect(policyVersionOf({ policy: { version: "  " } } as never, "v3")).toBe("v3");
    expect(policyVersionOf({ policy: { version: "" } } as never, "v3")).toBe("v3");
  });
  it("a named run policy version still reads", () => {
    expect(policyVersionOf({ policy: { version: "v2" } } as never, "v3")).toBe("v2");
    expect(policyVersionOf({ policy: null } as never, "v3")).toBe("v3");
  });
});
