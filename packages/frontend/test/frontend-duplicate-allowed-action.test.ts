import { describe, expect, it } from "vitest";
import { orderedActions } from "../src/screens/security/cases/actionSpec.ts";
describe("duplicate allowed action", () => {
  it("a duplicated allowed action is ordered once", () => {
    const record = { allowedActions: ["verify-link", "verify-link", "remediation", "remediation"] } as never;
    expect(orderedActions(record, false)).toEqual(["verify-link", "remediation"]);
  });
});
