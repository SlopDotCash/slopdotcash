// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/settlement/monthPledges.md, "Pool funding serves a vault's open total, or none without pledge support, with its pledges above zero from the previous UTC month on and every one still open"
import { type Period, periodContaining } from "@repo/settlement/kernels/calendar";
import { lockedByPledges, type PoolDisplay } from "../../gen/frontend__projections.ts";
import { cyclePoolFunding, type FundingMonthStart, type FundingPledge, type FundingVault, type PoolCap, type PoolFunding, poolFunding, promisedOwed, zeroedPoolCap } from "./poolFunding.ts";
import { vectors } from "./vectors.ts";

const VAULT = "0x4F891b8c3d3fab9150fcdc94176b96863cd02899";
const OTHER_VAULT = "0x1111111111111111111111111111111111111111";
const seconds = (iso: string) => Date.parse(iso) / 1000;
const november = periodContaining(seconds("2026-11-01T00:00:00Z"));
const december = periodContaining(seconds("2026-12-01T00:00:00Z"));
const january = periodContaining(seconds("2027-01-01T00:00:00Z"));
const executionSwitch: Readonly<Record<string, boolean>> = { "base-mainnet": true, ethereum: false, "robinhood-mainnet": true, "solana-mainnet": true };
const networkPays = (network: string) => executionSwitch[network] ?? true;

interface Case {
  readonly network?: string;
  readonly cap?: (period: Period) => bigint;
  readonly vaults: ReadonlyArray<Partial<FundingVault>> | undefined;
  readonly now: string;
  readonly twoVaults?: boolean;
}

const start = (free: bigint, withdrawn = 0n, blockTime = "2026-12-01T00:04:00Z"): FundingMonthStart => ({
  period: december,
  freeBalance: free,
  totalGrossWithdrawn: withdrawn,
  blockTime: seconds(blockTime),
});

const novemberStart: FundingMonthStart = { period: november, freeBalance: 250_000_000n, totalGrossWithdrawn: 0n, blockTime: seconds("2026-11-15T13:00:00Z") };

const newVaultOf = (monthStarts: ReadonlyArray<FundingMonthStart>, freeBalance: bigint, now: string): PoolFunding =>
  poolFunding({
    pool: { monthlyPool: true, deployments: [{ network: "base-mainnet", vault: VAULT }], capFor: () => 200_000_000n },
    read: "PoolCurrent",
    vaults: [{ network: "base-mainnet", vault: VAULT.toLowerCase(), freeBalance, totalGrossWithdrawn: 0n, monthStarts }],
    networkPays,
    nowMs: Date.parse(now),
  });

const spentVaultOf = (first: FundingMonthStart, freeBalance: bigint, totalGrossWithdrawn: bigint): PoolFunding =>
  poolFunding({
    pool: { monthlyPool: true, deployments: [{ network: "base-mainnet", vault: VAULT }], capFor: () => 200_000_000n },
    read: "PoolCurrent",
    vaults: [{ network: "base-mainnet", vault: VAULT.toLowerCase(), freeBalance, totalGrossWithdrawn, monthStarts: [first] }],
    networkPays,
    nowMs: Date.parse("2026-12-10T00:00:00Z"),
  });

const fundingOf = ({ network = "base-mainnet", cap = () => 250_000_000n, vaults, now, twoVaults = false }: Case): PoolFunding =>
  poolFunding({
    pool: { monthlyPool: true, deployments: twoVaults ? [{ network, vault: VAULT }, { network, vault: OTHER_VAULT }] : [{ network, vault: VAULT }], capFor: cap },
    read: vaults === undefined ? "PoolLoading" : "PoolCurrent",
    vaults: (vaults ?? []).map((vault) => ({ network: "base-mainnet", vault: VAULT.toLowerCase(), freeBalance: 250_000_000n, ...vault, ...(vault.monthStarts === undefined ? {} : { monthStarts: [novemberStart, ...vault.monthStarts] }) })),
    networkPays,
    nowMs: Date.parse(now),
  });

interface Shown {
  readonly display: PoolDisplay;
  readonly period: Period;
  readonly owed?: bigint;
}

const shownFunding = (funding: PoolFunding): Shown => {
  const owed = promisedOwed(funding);
  return owed === undefined ? { display: funding.display, period: funding.period } : { display: funding.display, period: funding.period, owed };
};

const midNovember = "2026-11-15T12:00:00Z";

export const oldPoolFundingVectorsKeepTheirOutcome = vectors<Case, Shown>([
  [{ vaults: [{}], now: midNovember }, { display: "PoolFunded", period: november, owed: 250_000_000n }],
  [{ vaults: [{ freeBalance: 249_999_999n }], now: midNovember }, { display: "PointsOnly", period: november }],
  [{ vaults: [], now: midNovember }, { display: "PointsOnly", period: november }],
  [{ vaults: undefined, now: midNovember }, { display: "PointsOnly", period: november }],
  [{ vaults: [{ freeBalance: null }], now: midNovember }, { display: "PointsOnly", period: november }],
  [{ vaults: [{ vault: "0xother" }], now: midNovember }, { display: "PointsOnly", period: november }],
  [{ network: "ethereum", vaults: [{ network: "ethereum" }], now: midNovember }, { display: "PointsOnly", period: november }],
  [{ network: "base-sepolia", vaults: [{ network: "base-sepolia" }], now: midNovember }, { display: "PoolFunded", period: november, owed: 250_000_000n }],
  [{ cap: (period) => (period === november ? 500_000_000n : 250_000_000n), vaults: [{}], now: midNovember }, { display: "PointsOnly", period: november }],
  [{ cap: () => 0n, vaults: [{}], now: midNovember }, { display: "PointsOnly", period: november }],
  [{ vaults: [{ freeBalance: 500_000_000n, totalGrossWithdrawn: 0n, monthStarts: [start(500_000_000n)] }], now: "2026-12-02T10:00:00Z" }, { display: "PoolFunded", period: december, owed: 500_000_000n }],
  [{ vaults: [{ freeBalance: 250_000_000n, totalGrossWithdrawn: 0n, monthStarts: [start(250_000_000n)] }], now: "2026-12-02T10:00:00Z" }, { display: "PointsOnly", period: december }],
  [{ vaults: [{ freeBalance: 900_000_000n, totalGrossWithdrawn: 0n, monthStarts: [start(0n)] }], now: "2026-12-10T00:00:00Z" }, { display: "PointsOnly", period: december }],
  [{ vaults: [{ freeBalance: 900_000_000n, totalGrossWithdrawn: 0n, monthStarts: [start(900_000_000n, 0n, "2026-12-01T02:00:00Z")] }], now: "2026-12-10T00:00:00Z" }, { display: "PointsOnly", period: december }],
  [{ vaults: [{ freeBalance: 250_000_000n, totalGrossWithdrawn: 0n, monthStarts: [start(500_000_000n)] }], now: "2026-12-05T00:00:00Z" }, { display: "PoolFunded", period: december, owed: 250_000_000n }],
  [{ vaults: [{ freeBalance: 100_000_000n, totalGrossWithdrawn: 400_000_000n, monthStarts: [start(500_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { display: "PoolWithdrawn", period: december }],
  [{ vaults: [{ freeBalance: 100_000_000n, monthStarts: [start(500_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { display: "PointsOnly", period: december }],
  [{ vaults: [{ freeBalance: 500_000_000n, monthStarts: [start(500_000_000n)] }], now: "2026-12-02T00:00:00Z" }, { display: "PoolFunded", period: december, owed: 500_000_000n }],
], (input) => shownFunding(fundingOf(input)));

const decemberCase = (free: bigint, withdrawn = 0n): Case => ({ vaults: [{ freeBalance: free, totalGrossWithdrawn: withdrawn, monthStarts: [start(500_000_000n)] }], now: "2026-12-10T00:00:00Z" });
const promised = fundingOf(decemberCase(400_000_000n));
const withdrawn = fundingOf(decemberCase(100_000_000n, 400_000_000n));
const pointsOnly = fundingOf({ vaults: undefined, now: "2026-12-10T00:00:00Z" });
const pool: PoolCap = { monthlyPool: true, monthlyCapMinor: 250_000_000n, hasCycleCaps: false };

export const unfundedPoolsShowZeroInTheirOwnAsset = vectors<readonly [PoolCap, PoolFunding], ReturnType<typeof zeroedPoolCap>>([
  [[pool, promised], undefined],
  [[pool, pointsOnly], { monthlyCapMinor: 0n, monthlyCapDisplay: "$0" }],
  [[pool, withdrawn], { monthlyCapMinor: 0n, monthlyCapDisplay: "$0" }],
  [[{ ...pool, assetKind: "token" }, pointsOnly], { monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" }],
  [[{ ...pool, assetKind: "native" }, pointsOnly], { monthlyCapMinor: 0n, monthlyCapDisplay: "0 TOKEN" }],
  [[{ ...pool, assetKind: "stablecoin" }, pointsOnly], { monthlyCapMinor: 0n, monthlyCapDisplay: "$0" }],
  [[{ ...pool, monthlyCapMinor: 0n }, pointsOnly], undefined],
  [[{ ...pool, monthlyCapMinor: 0n, hasCycleCaps: true }, pointsOnly], { monthlyCapMinor: 0n, monthlyCapDisplay: "$0" }],
  [[{ ...pool, monthlyPool: false }, pointsOnly], undefined],
], ([cap, funding]) => zeroedPoolCap(cap, funding));

const pledge = (period: FundingPledge["period"], amount: bigint, open = true): FundingPledge => ({ period, amount, open });

interface Pledged {
  readonly display: PoolDisplay;
  readonly locked: boolean;
}

const pledgedOf = (input: Case): Pledged => {
  const { facts, display } = fundingOf(input);
  return { display, locked: lockedByPledges(facts) };
};

const lockedFunded: Pledged = { display: "PoolFunded", locked: true };
const pointsAndUnlocked: Pledged = { display: "PointsOnly", locked: false };
const upgraded = (amount: bigint): Partial<FundingVault> => ({
  vault: OTHER_VAULT,
  freeBalance: 900_000_000n,
  openPledgedGross: amount,
  pledges: amount === 0n ? [] : [pledge(december, amount)],
  monthStarts: [start(900_000_000n)],
});

export const pledgedMonthsAreJudgedByTheirPledgesAlone = vectors<Case, Pledged>([
  [{ vaults: [{ openPledgedGross: 250_000_000n, pledges: [pledge(december, 250_000_000n)] }], now: "2026-12-10T00:00:00Z" }, lockedFunded],
  [{ vaults: [{ openPledgedGross: 250_000_000n, pledges: [pledge(december, 250_000_000n)] }], now: "2026-12-20T00:00:00Z" }, lockedFunded],
  [{ vaults: [{ openPledgedGross: 300_000_000n, pledges: [pledge(december, 300_000_000n)] }], now: "2026-12-10T00:00:00Z" }, lockedFunded],
  [{ vaults: [{ freeBalance: 900_000_000n, openPledgedGross: 0n, pledges: [], monthStarts: [start(900_000_000n)] }], now: "2026-12-10T00:00:00Z" }, pointsAndUnlocked],
  [{ vaults: [{ freeBalance: 900_000_000n, openPledgedGross: 0n, pledges: [] }], now: midNovember }, pointsAndUnlocked],
  [{ vaults: [{ openPledgedGross: 249_999_999n, pledges: [pledge(december, 249_999_999n)] }], now: "2026-12-10T00:00:00Z" }, pointsAndUnlocked],
  [{ vaults: [{ openPledgedGross: 250_000_000n, pledges: [pledge(january, 250_000_000n)] }], now: "2026-12-10T00:00:00Z" }, pointsAndUnlocked],
  [{ vaults: [{ openPledgedGross: 250_000_000n, pledges: [pledge(january, 250_000_000n)] }], now: "2027-01-05T00:00:00Z" }, lockedFunded],
  [{ vaults: [{ vault: "0xother", openPledgedGross: 250_000_000n, pledges: [pledge(november, 250_000_000n)] }], now: midNovember }, pointsAndUnlocked],
  [{ network: "ethereum", vaults: [{ network: "ethereum", openPledgedGross: 250_000_000n, pledges: [pledge(november, 250_000_000n)] }], now: midNovember }, pointsAndUnlocked],
  [{ twoVaults: true, vaults: [{ openPledgedGross: 100_000_000n, pledges: [pledge(december, 100_000_000n)] }, { vault: OTHER_VAULT, openPledgedGross: 150_000_000n, pledges: [pledge(december, 150_000_000n)] }], now: "2026-12-10T00:00:00Z" }, lockedFunded],
  [{ twoVaults: true, vaults: [{ freeBalance: 0n }, upgraded(250_000_000n)], now: "2026-12-10T00:00:00Z" }, lockedFunded],
  [{ twoVaults: true, vaults: [{ freeBalance: 500_000_000n, monthStarts: [start(500_000_000n)] }, upgraded(0n)], now: "2026-12-10T00:00:00Z" }, { display: "PoolFunded", locked: false }],
  [{ twoVaults: true, vaults: [{ freeBalance: 100_000_000n, monthStarts: [start(100_000_000n)] }, upgraded(0n)], now: "2026-12-10T00:00:00Z" }, pointsAndUnlocked],
], pledgedOf);

export const aLockedMonthPromisesNoFreeFunds = vectors<Case, bigint | undefined>([
  [{ vaults: [{ openPledgedGross: 250_000_000n, pledges: [pledge(december, 250_000_000n)] }], now: "2026-12-10T00:00:00Z" }, undefined],
  [{ vaults: [{ freeBalance: 500_000_000n, monthStarts: [start(500_000_000n)] }], now: "2026-12-02T10:00:00Z" }, 500_000_000n],
], (input) => promisedOwed(fundingOf(input)));

const emptyOnTheFirst: FundingMonthStart = { period: january, freeBalance: 0n, totalGrossWithdrawn: 0n, blockTime: seconds("2027-01-01T00:04:00Z") };
const heldOnTheFirst: FundingMonthStart = { ...emptyOnTheFirst, freeBalance: 500_000_000n };
const afterStart = "2027-01-12T00:00:00Z";
const heldCase = (vault: Partial<FundingVault>, now = afterStart): Case => ({ vaults: [{ totalGrossWithdrawn: 0n, monthStarts: [emptyOnTheFirst], ...vault }], now });
const unlocked: Partial<FundingVault> = { openPledgedGross: 0n, pledges: [] };

export const aMonthIsFundedOnceItsMoneyIsInFromTheStartHour = vectors<Case, PoolDisplay>([
  [heldCase({ freeBalance: 250_000_000n }), "PoolFunded"],
  [heldCase({ freeBalance: 250_000_000n }, "2027-01-11T23:59:59Z"), "PointsOnly"],
  [heldCase({ freeBalance: 249_999_999n }), "PointsOnly"],
  [heldCase({ freeBalance: 250_000_000n, ...unlocked }), "PoolFunded"],
  [heldCase({ freeBalance: 500_000_000n, ...unlocked }, "2027-02-01T00:10:00Z"), "PoolFunded"],
  [heldCase({ freeBalance: 250_000_000n, ...unlocked }, "2027-02-01T00:10:00Z"), "PointsOnly"],
  [heldCase({ freeBalance: 499_999_999n }, "2027-02-02T00:00:00Z"), "PointsOnly"],
  [heldCase({ freeBalance: 250_000_000n, openPledgedGross: 100_000_000n, pledges: [pledge(december, 100_000_000n)] }), "PointsOnly"],
  [heldCase({ freeBalance: 350_000_000n, openPledgedGross: 100_000_000n, pledges: [pledge(december, 100_000_000n)] }), "PoolFunded"],
  [heldCase({ freeBalance: 500_000_000n, openPledgedGross: 250_000_000n, pledges: [pledge(january, 250_000_000n)] }, "2027-02-01T00:10:00Z"), "PoolFunded"],
  [heldCase({ freeBalance: 0n, openPledgedGross: 250_000_000n, pledges: [pledge(january, 250_000_000n)] }), "PoolFunded"],
  [heldCase({ freeBalance: 100_000_000n, totalGrossWithdrawn: 400_000_000n, monthStarts: [heldOnTheFirst] }), "PoolWithdrawn"],
  [heldCase({ freeBalance: 100_000_000n, totalGrossWithdrawn: 150_000_000n }), "PointsOnly"],
], (input) => fundingOf(input).display);

const legacy: Partial<FundingVault> = { freeBalance: 500_000_000n, monthStarts: [start(500_000_000n)] };

export const aVaultWithoutPledgeSupportReadsAsBeforeWhenTheFieldsAreAbsent = vectors<string, boolean>([
  ["2026-12-02T00:00:00Z", true],
  ["2026-12-10T00:00:00Z", true],
  ["2026-12-20T00:00:00Z", true],
], (now) => {
  const omitted = shownFunding(fundingOf({ vaults: [legacy], now }));
  const explicit = shownFunding(fundingOf({ vaults: [{ ...legacy, openPledgedGross: null, pledges: [] }], now }));
  return omitted.display === explicit.display && omitted.owed === explicit.owed;
});

interface CycleFundingCase {
  readonly cycleId: string;
  readonly fundingState: "committed" | "pledged";
  readonly committedMinor?: bigint;
  readonly vaults: ReadonlyArray<Partial<FundingVault>>;
  readonly now: string;
}

export const openCyclesReadVaultFundingWhileClosedCyclesKeepCommittedMinor = vectors<CycleFundingCase, ReturnType<typeof cyclePoolFunding>>([
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: 600_000_000n, monthStarts: [start(600_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: true, fundedMinor: 600_000_000n }],
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: 600_000_000n, monthStarts: [start(600_000_000n)] }, { freeBalance: 600_000_000n, monthStarts: [start(600_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: true, fundedMinor: 600_000_000n }],
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: 150_000_000n, monthStarts: [start(150_000_000n)] }, { freeBalance: 150_000_000n, monthStarts: [start(150_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: false, fundedMinor: 150_000_000n }],
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: 150_000_000n, monthStarts: [start(150_000_000n)] }, { vault: VAULT, freeBalance: 150_000_000n, monthStarts: [start(150_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: false, fundedMinor: 150_000_000n }],
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: null }, { vault: VAULT, freeBalance: 600_000_000n, monthStarts: [start(600_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: false, fundedMinor: 0n }],
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: 0n, openPledgedGross: 250_000_000n, pledges: [pledge(december, 250_000_000n)] }, { freeBalance: 0n, openPledgedGross: 250_000_000n, pledges: [pledge(december, 250_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: true, fundedMinor: 250_000_000n }],
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: 0n, openPledgedGross: 250_000_000n, pledges: [pledge(december, 250_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: true, fundedMinor: 250_000_000n }],
  [{ cycleId: "2026-12", fundingState: "pledged", vaults: [{ freeBalance: 100_000_000n, monthStarts: [start(100_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: false, fundedMinor: 100_000_000n }],
  [{ cycleId: "2026-11", fundingState: "committed", committedMinor: 125_000_000n, vaults: [{ freeBalance: 600_000_000n, monthStarts: [start(600_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: true, fundedMinor: 125_000_000n }],
  [{ cycleId: "2026-11", fundingState: "pledged", committedMinor: 0n, vaults: [{ freeBalance: 600_000_000n, monthStarts: [start(600_000_000n)] }], now: "2026-12-10T00:00:00Z" }, { funded: false, fundedMinor: 0n }],
], ({ cycleId, fundingState, committedMinor, vaults, now }) => {
  const fullVaults: ReadonlyArray<FundingVault> = vaults.map((vault) => ({ network: "base-mainnet", vault: VAULT.toLowerCase(), freeBalance: 250_000_000n, ...vault }));
  const funding = fundingOf({ vaults, now });
  return cyclePoolFunding({ cycleId, fundingState, committedMinor, funding, deployments: [{ network: "base-mainnet", vault: VAULT }], vaults: fullVaults, networkPays });
});

export const aVaultCreatedMidMonthIsPromisedFromItsFirstRead = vectors<readonly [ReadonlyArray<FundingMonthStart>, bigint, string], Shown>([
  [[[start(200_000_000n, 0n, "2026-12-01T14:27:00Z")], 200_000_000n, "2026-12-02T14:00:00Z"], { display: "PoolFunded", period: december, owed: 200_000_000n }],
  [[[start(199_999_999n, 0n, "2026-12-01T14:27:00Z")], 199_999_999n, "2026-12-02T14:00:00Z"], { display: "PointsOnly", period: december }],
  [[[novemberStart, start(400_000_000n, 0n, "2026-12-01T14:27:00Z")], 400_000_000n, "2026-12-02T14:00:00Z"], { display: "PointsOnly", period: december }],
], ([starts, free, now]) => shownFunding(newVaultOf(starts, free, now)));

export const aNewVaultFundedAndThenWithdrawnShowsTheWithdrawal = vectors<readonly [FundingMonthStart, bigint, bigint], Shown>([
  [[start(0n, 0n, "2026-12-01T14:27:00Z"), 50_000_000n, 150_000_000n], { display: "PoolWithdrawn", period: december }],
  [[start(200_000_000n, 0n, "2026-12-01T14:27:00Z"), 50_000_000n, 150_000_000n], { display: "PoolWithdrawn", period: december }],
  [[start(0n, 0n, "2026-12-01T14:27:00Z"), 250_000_000n, 50_000_000n], { display: "PoolFunded", period: december, owed: 200_000_000n }],
  [[start(0n, 0n, "2026-12-01T14:27:00Z"), 200_000_000n, 0n], { display: "PoolFunded", period: december, owed: 200_000_000n }],
  [[start(0n, 0n, "2026-12-01T14:27:00Z"), 100_000_000n, 0n], { display: "PointsOnly", period: december }],
  [[start(0n, 0n, "2026-12-01T14:27:00Z"), 100_000_000n, 50_000_000n], { display: "PointsOnly", period: december }],
], ([first, free, withdrawn]) => shownFunding(spentVaultOf(first, free, withdrawn)));
