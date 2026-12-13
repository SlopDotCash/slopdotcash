// spec/contributor/evaluationRun.md, "The proving-ground page counts each project's evaluation pull requests as merged, rejected or open"
import { describe, expect, it } from "vitest";
import { paymentTermsValid } from "../src/reads/provingGround.vibe";

function answer(top: string, funds: Array<[string, string]>) {
  return { projectId: top, funds: funds.map(([fundId, projectId]) => ({ fund: { fundId, projectId } })) } as never;
}

describe("proving-ground payment terms identity", () => {
  it("accepts terms naming the asked project throughout", () => {
    expect(paymentTermsValid(answer("alpha", [["f1", "alpha"], ["f2", "alpha"]]), "alpha")).toBe(true);
    expect(paymentTermsValid(answer("alpha", []), "alpha")).toBe(true);
  });

  it("refuses a top-level project other than the one asked for", () => {
    expect(paymentTermsValid(answer("beta", [["f1", "beta"]]), "alpha")).toBe(false);
  });

  it("refuses a fund belonging to another project", () => {
    expect(paymentTermsValid(answer("alpha", [["f1", "beta"]]), "alpha")).toBe(false);
  });

  it("refuses duplicate or empty fund ids", () => {
    expect(paymentTermsValid(answer("alpha", [["f1", "alpha"], ["f1", "alpha"]]), "alpha")).toBe(false);
    expect(paymentTermsValid(answer("alpha", [["", "alpha"]]), "alpha")).toBe(false);
    expect(paymentTermsValid(answer("alpha", [["  ", "alpha"]]), "alpha")).toBe(false);
  });
});
