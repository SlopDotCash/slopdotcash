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

it('reads a project where the escrow deployment vault is shaped for its network still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "solana-mainnet-beta", vault: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "Base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "base", vault: "0x5e1f0000000000000000000000000000000000aa" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "solana", vault: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }] } }))).toBeDefined();
});

it('refuses a project where the escrow deployment vault is shaped for its network still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "base-mainnet", vault: "not-a-vault" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "ethereum-mainnet", vault: "0x0000000000000000000000000000000000000000" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "robinhood-mainnet", vault: "0x123" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "solana-mainnet-beta", vault: "0x1111111111111111111111111111111111111111" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "solana-mainnet-beta", vault: "1111111111111111111111111111111" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "Base-mainnet", vault: "not-a-vault" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "SOLANA-mainnet-beta", vault: "11111111111111111111111111111111" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "solana-mainnet-beta", vault: "11111111111111111111111111111111" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "bitcoin", vault: "not-a-vault" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "baseball", vault: "0x5e1f0000000000000000000000000000000000aa" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "solanax-mainnet", vault: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ escrow: { deployments: [{ network: "polygon-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa" }] } }))).toBeUndefined();
});
