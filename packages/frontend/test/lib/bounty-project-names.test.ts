// spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
import { expect, it } from "vitest";
import { bountyProjectOf } from "../../src/screens/funding/awards/bounty.schema.ts";

const project = (id: unknown, slug: unknown) => ({
  id,
  slug,
  securityBounty: { amount: { network: "base" }, intake: { repository: "owner/intake" } },
});

it("reads a bounty project naming its id and slug", () => {
  expect(bountyProjectOf(project("demo", "demo"))).toBeDefined();
});

it("refuses a bounty project with an unnamed or padded id or slug", () => {
  for (const bad of ["", " ", " demo", "demo "]) {
    expect(bountyProjectOf(project(bad, "demo"))).toBeUndefined();
    expect(bountyProjectOf(project("demo", bad))).toBeUndefined();
  }
});
