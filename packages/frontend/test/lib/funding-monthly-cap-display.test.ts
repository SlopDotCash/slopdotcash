// spec/frontend/monthLock.md, "Story: Lock months from the owner's wallet"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const project = (reward: unknown) => ({ id: "demo", slug: "demo", reward });

it("reads a funding reward with a named monthly cap display, or none", () => {
  expect(Result.isSuccess(decode(project({ kind: "monthly-pool", monthlyCapDisplay: "250 USDC" })))).toBe(true);
  expect(Result.isSuccess(decode(project({ kind: "monthly-pool" })))).toBe(true);
});

it("refuses a funding reward with a blank or padded monthly cap display", () => {
  for (const bad of ["", " ", " 250 USDC", "250 USDC ", 42, null]) {
    expect(Result.isSuccess(decode(project({ kind: "monthly-pool", monthlyCapDisplay: bad })))).toBe(false);
  }
});
