// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
import { expect, it } from "vitest";
import { deploymentsOf, fundingProjectOf } from "../../src/screens/funding/vault/project.schema.ts";

const vault = "0x5e1f0000000000000000000000000000000000aa";
const recordOf = (kind: unknown) => ({
  id: "slop",
  slug: "slop",
  reward: { kind: "monthly-pool" },
  escrow: {
    deployments: [
      {
        network: "base-mainnet",
        vault,
        asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
        owner: "0x00000000000000000000000000000000000000a1",
        ...(kind === undefined ? {} : { kind }),
      },
    ],
  },
});

it("reads an ordinary deployment and leaves a prize deployment out", () => {
  const ordinary = fundingProjectOf(recordOf(undefined));
  const prize = fundingProjectOf(recordOf("prize"));
  expect(ordinary === undefined ? undefined : deploymentsOf(ordinary).map((deployment) => deployment.vault)).toEqual([vault]);
  expect(prize === undefined ? undefined : deploymentsOf(prize)).toEqual([]);
});

it("refuses a funding project whose deployment kind names no deployment kind", () => {
  for (const kind of ["Prize", "PRIZE", " prize", "prize ", "", "monthly", "escrow", "prize-vault"]) {
    expect(fundingProjectOf(recordOf(kind))).toBeUndefined();
  }
});
