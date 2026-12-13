import { describe, expect, it } from "vitest";
import { deploymentsOf, type FundingProject } from "../src/screens/funding/vault/project.schema.ts";

function project(kinds: Array<string | undefined>): FundingProject {
  return {
    id: "proj",
    slug: "proj",
    reward: { kind: "monthly-pool" },
    escrow: {
      deployments: kinds.map((kind, index) => ({
        network: "base-mainnet",
        vault: `0x${String(index)}`,
        asset: "0xasset",
        owner: "0xowner",
        ...(kind === undefined ? {} : { kind }),
      })),
    },
  };
}

describe("deploymentsOf", () => {
  it(`leaves every spelling of a prize vault out of the project deployments (spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault")`, () => {
    const shown = deploymentsOf(project(["prize", "Prize", " prize ", undefined, "monthly"]));
    expect(shown.map((deployment) => deployment.vault)).toEqual(["0x3", "0x4"]);
  });
});
