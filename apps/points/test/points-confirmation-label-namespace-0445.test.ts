// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { isConfirmationLabel } from "../src/kernels/scoring/selection.ts";

describe("confirmation labels", () => {
  it("reads every confirmation word behind a status namespace", () => {
    expect(isConfirmationLabel("confirmed")).toBe(true);
    expect(isConfirmationLabel("status: confirmed")).toBe(true);
    expect(isConfirmationLabel("status:confirmed")).toBe(true);
    expect(isConfirmationLabel("status/confirmed")).toBe(true);
    expect(isConfirmationLabel("status: triaged")).toBe(true);
    expect(isConfirmationLabel("status/triaged")).toBe(true);
    expect(isConfirmationLabel("validated")).toBe(true);
    expect(isConfirmationLabel("status: validated")).toBe(true);
    expect(isConfirmationLabel("status/validated")).toBe(true);
  });

  it("keeps non-confirmation status values unconfirmed", () => {
    expect(isConfirmationLabel("status: ready")).toBe(false);
    expect(isConfirmationLabel("status: confirmed-ish")).toBe(false);
    expect(isConfirmationLabel("unconfirmed")).toBe(false);
    expect(isConfirmationLabel("bug")).toBe(false);
  });
});
