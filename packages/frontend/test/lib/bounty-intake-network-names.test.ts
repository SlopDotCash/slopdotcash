// spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
import { expect, it } from "vitest";
import { bountyProjectOf } from "../../src/screens/funding/awards/bounty.schema.ts";

const project = (network: unknown, repository: unknown) => ({
  id: "demo",
  slug: "demo",
  securityBounty: { amount: { network }, intake: { repository } },
});

it("reads a bounty project that names its intake repository and network, or a null network", () => {
  expect(bountyProjectOf(project("base-mainnet", "owner/intake"))).toBeDefined();
  expect(bountyProjectOf(project(null, "owner/intake"))).toBeDefined();
});

it("refuses a bounty project with an unnamed or padded intake repository or network", () => {
  for (const bad of ["", " ", " owner/intake", "owner/intake "]) {
    expect(bountyProjectOf(project("base-mainnet", bad))).toBeUndefined();
  }
  for (const bad of ["", " ", " base-mainnet", "base-mainnet "]) {
    expect(bountyProjectOf(project(bad, "owner/intake"))).toBeUndefined();
  }
});
