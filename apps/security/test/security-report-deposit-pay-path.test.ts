// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositPayPath } from "../src/client/reportDeposit.ts";

describe("report deposit pay path", () => {
  it("keeps a case id inside its own path segment", () => {
    expect(reportDepositPayPath("../admin")).toBe("/fee/report/..%2Fadmin");
    expect(reportDepositPayPath("sc_12345678")).toBe("/fee/report/sc_12345678");
  });
});
