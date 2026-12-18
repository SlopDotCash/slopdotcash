import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it('reads a project where the private security bounty settles through a vault separate from the project escrow still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base", vault: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }] } }, escrow: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }, escrow: { deployments: [{ network: "ethereum", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base-mainnet", vault: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }] } }, escrow: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the private security bounty settles through a vault separate from the project escrow still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }, escrow: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base", vault: "0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }] } }, escrow: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "solana", vault: "Vault1111111111111111111111111111111111111", programId: "Program11111111111111111111111111111111111" }] } }, escrow: { deployments: [{ network: "solana", vault: "Vault1111111111111111111111111111111111111" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "Base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }, escrow: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base-mainnet", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }, escrow: { deployments: [{ network: "base", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "base", vault: "0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }] } }, escrow: { deployments: [{ network: "Base-Mainnet", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "1000000" }, funding: { state: "verified" }, settlement: { deployments: [{ network: "ethereum-mainnet", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }, escrow: { deployments: [{ network: "eth", vault: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }] } }))).toBeUndefined();
});
