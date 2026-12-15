import { expect, it } from "vitest";
import { bountyProjectOf } from "../../src/screens/funding/awards/bounty.schema.ts";

const projectOfFields = (securityBounty: Record<string, unknown>) => ({ id: "demo", slug: "demo", securityBounty });

it('reads a bounty where a named bounty settlement chain matches its amount network (spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot")', () => {
  expect(bountyProjectOf(projectOfFields({ amount: { network: "base" }, intake: { repository: "demo/demo" }, settlement: { chain: "base", deployments: [] } }))).toBeDefined();
  expect(bountyProjectOf(projectOfFields({ amount: { network: "base" }, intake: { repository: "demo/demo" } }))).toBeDefined();
});

it('refuses a bounty where a named bounty settlement chain matches its amount network does not hold (spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot")', () => {
  expect(bountyProjectOf(projectOfFields({ amount: { network: "base" }, intake: { repository: "demo/demo" }, settlement: { chain: "solana", deployments: [] } }))).toBeUndefined();
  expect(bountyProjectOf(projectOfFields({ amount: { network: null }, intake: { repository: "demo/demo" }, settlement: { chain: "base", deployments: [] } }))).toBeUndefined();
});
