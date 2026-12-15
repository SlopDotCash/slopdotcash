// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"; spec/settlement/vaultSnapshots.md, "The first finalized read of each UTC month is recorded once per vault and never changes"
import { Arbitrary } from "effect";
import { contract } from "vibestack/testing";
import { fromAmount } from "./amounts.ts";
import { type Period, periodContaining } from "./calendar.ts";
import { type FactsVault, type PoolFacts, poolFacts } from "./poolFacts.ts";

const VAULT = "0x4F891b8c3d3fab9150fcdc94176b96863cd02899";
const seconds = (iso: string) => Date.parse(iso) / 1000;
const november: Period = periodContaining(seconds("2026-11-01T00:00:00Z"));
const december: Period = periodContaining(seconds("2026-12-01T00:00:00Z"));
const january: Period = periodContaining(seconds("2027-01-01T00:00:00Z"));
const midDecember = seconds("2026-12-15T12:00:00Z");
const cap = 250_000_000n;

interface Shown {
  readonly freeNow: bigint;
  readonly monthStartRead: boolean;
  readonly freeAtStart: bigint;
  readonly withdrawnSince: boolean;
  readonly pledgeSupport: boolean;
  readonly pledged: bigint;
}

const shown = (facts: PoolFacts): Shown => ({
  freeNow: fromAmount(facts.freeNow),
  monthStartRead: facts.monthStartRead,
  freeAtStart: fromAmount(facts.freeAtStart),
  withdrawnSince: facts.withdrawnSince,
  pledgeSupport: facts.pledgeSupport,
  pledged: fromAmount(facts.pledged),
});

const vault = (fields: Partial<FactsVault>): FactsVault => ({ network: "base-sepolia", vault: VAULT.toLowerCase(), freeBalance: cap, ...fields });

const firstRead = { period: december, freeBalance: cap, totalGrossWithdrawn: 0n, blockTime: seconds("2026-12-01T00:04:00Z") };

const cases: ReadonlyArray<readonly [ReadonlyArray<FactsVault>, Shown]> = [
  [
    [vault({ freeBalance: 0n, openPledgedGross: cap, pledges: [{ period: december, amount: cap, open: true }, { period: january, amount: cap, open: true }] })],
    { freeNow: 0n, monthStartRead: false, freeAtStart: 0n, withdrawnSince: false, pledgeSupport: true, pledged: cap },
  ],
  [
    [vault({ totalGrossWithdrawn: 0n, monthStarts: [firstRead] })],
    { freeNow: cap, monthStartRead: true, freeAtStart: cap, withdrawnSince: false, pledgeSupport: false, pledged: 0n },
  ],
  [
    [vault({ freeBalance: cap - 1n, totalGrossWithdrawn: 1n, monthStarts: [firstRead] })],
    { freeNow: cap - 1n, monthStartRead: true, freeAtStart: cap, withdrawnSince: true, pledgeSupport: false, pledged: 0n },
  ],
  [
    [vault({ openPledgedGross: null, pledges: [], monthStarts: [firstRead] })],
    { freeNow: cap, monthStartRead: true, freeAtStart: cap, withdrawnSince: false, pledgeSupport: false, pledged: 0n },
  ],
  [
    [
      vault({ freeBalance: 150_000_000n, totalGrossWithdrawn: 0n, monthStarts: [{ ...firstRead, freeBalance: 150_000_000n }] }),
      vault({ freeBalance: 150_000_000n, totalGrossWithdrawn: 0n, monthStarts: [{ ...firstRead, freeBalance: 150_000_000n }] }),
    ],
    { freeNow: 150_000_000n, monthStartRead: true, freeAtStart: 150_000_000n, withdrawnSince: false, pledgeSupport: false, pledged: 0n },
  ],
  [
    [
      vault({ freeBalance: 150_000_000n, totalGrossWithdrawn: 0n, monthStarts: [{ ...firstRead, freeBalance: 150_000_000n }] }),
      vault({ vault: VAULT, freeBalance: 150_000_000n, totalGrossWithdrawn: 0n, monthStarts: [{ ...firstRead, freeBalance: 150_000_000n }] }),
    ],
    { freeNow: 150_000_000n, monthStartRead: true, freeAtStart: 150_000_000n, withdrawnSince: false, pledgeSupport: false, pledged: 0n },
  ],
  [
    [
      vault({ freeBalance: 0n, openPledgedGross: 150_000_000n, pledges: [{ period: december, amount: 150_000_000n, open: true }] }),
      vault({ freeBalance: 0n, openPledgedGross: 150_000_000n, pledges: [{ period: december, amount: 150_000_000n, open: true }] }),
    ],
    { freeNow: 0n, monthStartRead: false, freeAtStart: 0n, withdrawnSince: false, pledgeSupport: true, pledged: 150_000_000n },
  ],
  [
    [vault({ network: "base-mainnet", openPledgedGross: cap, pledges: [{ period: december, amount: cap, open: false }] }), vault({ vault: "0xother" })],
    { freeNow: 0n, monthStartRead: false, freeAtStart: 0n, withdrawnSince: false, pledgeSupport: false, pledged: 0n },
  ],
  [
    [vault({ totalGrossWithdrawn: 0n, monthStarts: [{ period: november, freeBalance: cap, totalGrossWithdrawn: 0n, blockTime: seconds("2026-11-15T13:00:00Z") }, { period: december, freeBalance: cap, totalGrossWithdrawn: 0n, blockTime: seconds("2026-11-30T23:30:00Z") }] })],
    { freeNow: cap, monthStartRead: false, freeAtStart: 0n, withdrawnSince: false, pledgeSupport: false, pledged: 0n },
  ],
  [
    [vault({ totalGrossWithdrawn: 0n, monthStarts: [{ period: december, freeBalance: cap, totalGrossWithdrawn: 0n, blockTime: seconds("2027-01-05T00:00:00Z") }] })],
    { freeNow: cap, monthStartRead: false, freeAtStart: 0n, withdrawnSince: false, pledgeSupport: false, pledged: 0n },
  ],
];

const run = (vaults: ReadonlyArray<FactsVault>) =>
  shown(poolFacts({
    pool: { monthlyPool: true, deployments: [{ network: "base-sepolia", vault: VAULT }, { network: "ethereum", vault: VAULT }], capFor: () => cap },
    read: "PoolCurrent",
    vaults,
    pays: (network) => network !== "ethereum",
    nowSeconds: midDecember,
  }));

const same = (left: Shown, right: Shown) => (Object.keys(left) as Array<keyof Shown>).every((key) => left[key] === right[key]);

const lateRead = { period: december, freeBalance: cap, totalGrossWithdrawn: 0n, blockTime: seconds("2026-12-01T14:27:00Z") };
const novemberRead = { period: periodContaining(seconds("2026-11-15T00:00:00Z")), freeBalance: cap, totalGrossWithdrawn: 0n, blockTime: seconds("2026-11-15T13:00:00Z") };

const startOf = (vaults: ReadonlyArray<FactsVault>) => {
  const facts = poolFacts({
    pool: { monthlyPool: true, deployments: [{ network: "base-sepolia", vault: VAULT }], capFor: () => cap },
    read: "PoolCurrent",
    vaults,
    pays: () => true,
    nowSeconds: midDecember,
  });
  return { monthStartRead: facts.monthStartRead, priorAmount: fromAmount(facts.priorAmount), freeAtStart: fromAmount(facts.freeAtStart) };
};

export const poolFactsCountANewVaultFromItsFirstReadAndOweNoMonthBeforeIt = contract({
  input: Arbitrary.Constant(null),
  run: () => [startOf([vault({ monthStarts: [lateRead] })]), startOf([vault({ monthStarts: [novemberRead, lateRead] })]), startOf([vault({ monthStarts: [novemberRead, firstRead] })]), startOf([vault({ freeBalance: 0n, openPledgedGross: cap, pledges: [{ period: december, amount: cap, open: true }] })]), startOf([vault({ monthStarts: [{ ...lateRead, freeBalance: 0n }] })]), startOf([vault({ freeBalance: 0n, monthStarts: [novemberRead, firstRead] })])],
  invariant: (_, outcomes) =>
    outcomes[0]?.monthStartRead === true && outcomes[0]?.priorAmount === 0n
    && outcomes[1]?.monthStartRead === false && outcomes[1]?.priorAmount === cap
    && outcomes[2]?.monthStartRead === true && outcomes[2]?.priorAmount === cap
    && outcomes[3]?.priorAmount === 0n
    && outcomes[4]?.freeAtStart === cap
    && outcomes[5]?.freeAtStart === cap,
});

export const poolFactsCountPledgesOnlyInPledgingVaultsAndFreeFundsElsewhere = contract({
  input: Arbitrary.Constant(cases),
  run: (all) => all.map(([vaults]) => run(vaults)),
  invariant: (all, outcomes) => all.every(([, expected], index) => {
    const outcome = outcomes[index];
    return outcome !== undefined && same(outcome, expected);
  }),
});

const spent = (first: { readonly freeBalance: bigint }, freeBalance: bigint, totalGrossWithdrawn: bigint) => {
  const facts = poolFacts({
    pool: { monthlyPool: true, deployments: [{ network: "base-sepolia", vault: VAULT }], capFor: () => cap },
    read: "PoolCurrent",
    vaults: [vault({ freeBalance, totalGrossWithdrawn, monthStarts: [{ ...lateRead, freeBalance: first.freeBalance }] })],
    pays: () => true,
    nowSeconds: midDecember,
  });
  return { freeAtStart: fromAmount(facts.freeAtStart), withdrawnSince: facts.withdrawnSince };
};

export const poolFactsKeepANewVaultsWithdrawalInWhatItHeld = contract({
  input: Arbitrary.Constant(null),
  run: () => [spent({ freeBalance: 0n }, cap / 5n, cap - cap / 5n), spent({ freeBalance: cap }, cap / 5n, cap - cap / 5n), spent({ freeBalance: 0n }, cap, 0n), spent({ freeBalance: cap }, 0n, 0n)],
  invariant: (_, outcomes) =>
    outcomes[0]?.freeAtStart === cap && outcomes[0]?.withdrawnSince === true
    && outcomes[1]?.freeAtStart === cap && outcomes[1]?.withdrawnSince === true
    && outcomes[2]?.freeAtStart === cap && outcomes[2]?.withdrawnSince === false
    && outcomes[3]?.freeAtStart === cap && outcomes[3]?.withdrawnSince === false,
});
