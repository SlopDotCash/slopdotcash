import { describe, expect, it } from "vitest";
import { paymentsOn, vaultStateLabel } from "../src/screens/public/funding.ts";

const networkPays = (network: string) => network === "base-mainnet";
const project = (kind: string, networks: ReadonlyArray<string>) =>
  ({ reward: { kind }, escrow: { deployments: networks.map((network) => ({ network })) } }) as never;

describe("a public project recorded with underscores", () => {
  it("still reads its funding state", () => {
    expect(vaultStateLabel(project("external_prize_share", ["base_mainnet"]), networkPays)).toBe("Not applicable");
    expect(paymentsOn(project("external_prize_share", ["base_mainnet"]), networkPays)).toBe(false);
    expect(vaultStateLabel(project("monthly_pool", ["base_mainnet"]), networkPays)).toBe("Live");
    expect(paymentsOn(project("monthly_pool", ["Base Mainnet"]), networkPays)).toBe(true);
    expect(vaultStateLabel(project("monthly-pool", ["solana_mainnet"]), networkPays)).toBe("Set up");
    expect(vaultStateLabel(project("monthly-pool", []), networkPays)).toBe("Not set up");
  });
});
