// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"

export type RetiredKind = "script" | "durableObject" | "queue";

export interface Retired {
  readonly kind: RetiredKind;
  readonly name: string;
  readonly reason: string;
}

const inactiveExecutor = "Inactive payment executor role: Slop deploys no relayer and no dispatcher (PRD PAY-04); removal only by an owner-approved operator plan";
const inactiveTestnetKeeper = "Operator-deployed testnet payment keeper outside Slop's site/Worker release workflow (PRD PAY-04); removal only by an owner-approved operator plan";

const paymentStacks = [
  "slop-payments-base-mainnet",
  "slop-payments-ethereum",
  "slop-payments-robinhood-mainnet",
  "slop-payments-solana-mainnet",
  "slop-payments-base-sepolia-staging",
  "slop-payments-ethereum-sepolia-staging",
  "slop-payments-robinhood-testnet-staging",
  "slop-payments-solana-devnet-staging",
] as const;

const testnetKeepers = [
  "slop-testnet-keeper-base-sepolia",
  "slop-testnet-keeper-ethereum-sepolia",
  "slop-testnet-keeper-robinhood-testnet",
] as const;

export const retired: ReadonlyArray<Retired> = [
  ...paymentStacks.flatMap((stack) => [
    { kind: "script" as const, name: `${stack}-relayer`, reason: inactiveExecutor },
    { kind: "script" as const, name: `${stack}-dispatcher`, reason: inactiveExecutor },
  ]),
  ...testnetKeepers.map((name) => ({ kind: "script" as const, name, reason: inactiveTestnetKeeper })),
];

/** @throws {never} */
export function retiredScripts(): ReadonlySet<string> {
  return new Set(retired.filter((entry) => entry.kind === "script").map((entry) => entry.name));
}
