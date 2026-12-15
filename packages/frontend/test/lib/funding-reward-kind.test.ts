// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const project = (kind: unknown) => ({ id: "demo", slug: "demo", reward: { kind } });

it("reads a funding project whose reward kind is a published kind", () => {
  for (const kind of ["monthly-pool", "external-prize-share", "security-bounty"])
    expect(Result.isSuccess(decode(project(kind)))).toBe(true);
});

it("refuses a funding project whose reward kind is no published kind", () => {
  for (const kind of ["", "monthly", "Monthly-Pool", "external_prize_share", "bounty", "prize", "none", 42, null])
    expect(Result.isSuccess(decode(project(kind)))).toBe(false);
});
