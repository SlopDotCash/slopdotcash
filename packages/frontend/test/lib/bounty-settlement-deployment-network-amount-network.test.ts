import { expect, it } from "vitest";
import { bountyProjectOf } from "../../src/screens/funding/awards/bounty.schema.ts";

const projectOfFields = (securityBounty: Record<string, unknown>) => ({ id: "demo", slug: "demo", securityBounty });

it('reads a bounty where a bounty settlement deployment network sits on its amount network (spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot")', () => {
  expect(bountyProjectOf(projectOfFields({ amount: { network: "base" }, intake: { repository: "demo/demo" }, settlement: { chain: "base", deployments: [{ network: "base-mainnet", vault: "vault", asset: "asset", owner: "owner" }] } }))).toBeDefined();
  expect(bountyProjectOf(projectOfFields({ amount: { network: "base" }, intake: { repository: "demo/demo" } }))).toBeDefined();
});

it('refuses a bounty where a bounty settlement deployment network sits on its amount network does not hold (spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot")', () => {
  expect(bountyProjectOf(projectOfFields({ amount: { network: "base" }, intake: { repository: "demo/demo" }, settlement: { chain: "base", deployments: [{ network: "solana-mainnet", vault: "vault", asset: "asset", owner: "owner" }] } }))).toBeUndefined();
  expect(bountyProjectOf(projectOfFields({ amount: { network: null }, intake: { repository: "demo/demo" }, settlement: { deployments: [{ network: "base-mainnet", vault: "vault", asset: "asset", owner: "owner" }] } }))).toBeUndefined();
});
