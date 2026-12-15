import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingDeployment } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingDeployment);
const deployment = (overrides: Record<string, unknown>) => ({
  network: "base", vault: "0xvault", asset: "0xasset", owner: "0xowner", ...overrides,
});
const bad = ["", " ", " named", "named "];

it("reads a funding deployment naming its program and project PDA, nulls, or none", () => {
  expect(Result.isSuccess(decode(deployment({ programId: "prog1", projectPda: "pda1" })))).toBe(true);
  expect(Result.isSuccess(decode(deployment({ programId: null, projectPda: null })))).toBe(true);
  expect(Result.isSuccess(decode(deployment({})))).toBe(true);
});
it("refuses a funding deployment naming no program or project PDA, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(deployment({ programId: value })))).toBe(false);
    expect(Result.isSuccess(decode(deployment({ projectPda: value })))).toBe(false);
  }
});
