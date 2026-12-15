// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const good = { network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa" };

it("reads a managed manifest whose escrow deployments are named vault records", () => {
  for (const deployments of [[], [good], [{ ...good, kind: "escrow" }], [{ ...good, kind: "prize", prizeId: "0x11" }]])
    expect(Result.isSuccess(decode({ ...base, escrow: { deployments } }))).toBe(true);
});

it("refuses a managed manifest whose escrow deployment is no named vault record", () => {
  const bad = ["yes", 42, null, {}, { network: "base-mainnet" }, { vault: good.vault }, { ...good, network: "" },
    { ...good, vault: "" }, { ...good, network: 8453 }, { ...good, kind: "Prize" }, { ...good, kind: "monthly" }, { ...good, kind: "" }];
  for (const deployment of bad) expect(Result.isSuccess(decode({ ...base, escrow: { deployments: [deployment] } }))).toBe(false);
});
