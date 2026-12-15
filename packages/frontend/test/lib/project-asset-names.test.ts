import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProjectRecord } from "../../src/screens/projects/project.schema.ts";

const decode = Schema.decodeUnknownResult(ProjectRecord);
const asset = (overrides: Record<string, unknown>) => ({
  kind: "stablecoin",
  network: "base",
  address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  symbol: "USDC",
  decimals: 6,
  ...overrides,
});
const project = (rewardAsset: Record<string, unknown>) => ({
  id: "project-1",
  slug: "acme-vault",
  name: "Acme Vault",
  description: "A vault for acme assets",
  status: "active",
  steward: { displayName: "Acme", github: { profileUrl: "https://github.com/acme" } },
  links: { repository: "https://github.com/acme/vault" },
  repositories: [],
  reward: { kind: "monthly-pool", monthlyCapMinor: "1000000", monthlyCapDisplay: "1 USDC" },
  rewardAsset,
});

it("reads a project record whose reward asset names its address and symbol", () => {
  expect(Result.isSuccess(decode(project(asset({}))))).toBe(true);
});

it("refuses a project record with an unnamed or padded reward asset address or symbol", () => {
  for (const field of ["address", "symbol"]) {
    for (const bad of ["", " ", " named", "named "]) {
      expect(Result.isSuccess(decode(project(asset({ [field]: bad }))))).toBe(false);
    }
  }
});
