// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { describe, expect, it } from "vitest";
import { reportDepositPayPath } from "../src/client/reportDeposit.ts";

describe("reportDepositPayPath", () => {
  it("keeps a canonical case id as the single final segment", () => {
    expect(reportDepositPayPath("sc_12345678")).toBe("/fee/report/sc_12345678");
  });

  it("encodes a case id that carries path, query or fragment characters", () => {
    expect(reportDepositPayPath("../admin?x=1#y")).toBe("/fee/report/..%2Fadmin%3Fx%3D1%23y");
    expect(reportDepositPayPath("sc_1234 5678")).toBe("/fee/report/sc_1234%205678");
  });
});
