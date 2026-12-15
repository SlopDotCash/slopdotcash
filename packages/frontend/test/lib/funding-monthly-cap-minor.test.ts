// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const project = (reward: unknown) => ({ id: "demo", slug: "demo", reward });

it("reads a funding reward whose monthly caps are canonical minor units", () => {
  expect(Result.isSuccess(decode(project({ kind: "monthly-pool" })))).toBe(true);
  expect(Result.isSuccess(decode(project({ kind: "monthly-pool", monthlyCapMinor: "0" })))).toBe(true);
  expect(Result.isSuccess(decode(project({ kind: "monthly-pool", monthlyCapMinor: "250000000", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "999000000" }] })))).toBe(true);
});

it("refuses a funding reward whose monthly cap is no canonical minor amount", () => {
  for (const bad of ["", "-1", "01", "1.5", " 0", "0 ", "0x10", "+5", "1e3", "soon", 42, null]) {
    expect(Result.isSuccess(decode(project({ kind: "monthly-pool", monthlyCapMinor: bad })))).toBe(false);
    expect(Result.isSuccess(decode(project({ kind: "monthly-pool", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: bad }] })))).toBe(false);
  }
});
