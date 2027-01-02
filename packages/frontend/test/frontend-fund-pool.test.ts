// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"; spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "The amount to deposit covers what the vault must hold for the month to count"; spec/frontend/fundPool.md, "Funding aims at this month only while it can still count, and otherwise at the next one"; spec/frontend/fundPool.md, "A deadline is midnight UTC on the 1st, told in the viewer's own time"
import { fromAmount, toAmount } from "@repo/settlement/kernels/amounts";
import { type Period, parsePeriod, periodStartSeconds } from "@repo/settlement/kernels/calendar";
import { describe, expect, it } from "vitest";
import { type FundFacts, missing, nextStep, required, saysChecking, saysReady, targetsNow, viewerOf } from "../gen/frontend__fundPool.ts";
import type { Chain } from "@repo/settlement/kernels/networks";
import { MAINNETS } from "../src/kernels/assetText.ts";
import { poolChains, rewardChains } from "../src/screens/setup/fields/rewardAsset.ts";
import { emptyProposal } from "../src/flows/projects/proposal.ts";
import { proposalErrors } from "../src/screens/setup/proposal/form.ts";
import type { PoolRead } from "../gen/frontend__projections.ts";
import { networkPays } from "../src/kernels/payingNetworks.ts";
import { type FundingVault, poolFunding } from "../src/kernels/poolFunding.ts";
import { deadlineText, fundFacts, guidable, lockOpensText, stopHereText, targetPeriod } from "../src/screens/funding/pool/facts.ts";
import { linkedMonths, sponsorLink } from "../src/screens/funding/pool/sponsorLink.ts";
import { sponsorTold } from "../src/screens/funding/pool/sponsorTold.ts";
import { suggestionsOf, toldOf } from "../src/screens/funding/pool/steps.ts";
import { standingOf } from "../src/screens/funding/vault/standing.ts";
import { deploymentsOf, type FundingProject, fundingProjectOf, monthlyCapAt } from "../src/screens/funding/vault/project.schema.ts";

const usd = (n: number) => toAmount(BigInt(n) * 1_000_000n);
const now = Date.parse("2026-12-24T17:00:00Z");
const caps = (...amounts: ReadonlyArray<number>) => amounts.map((cap) => ({ cap: usd(cap), locked: usd(0) }));
const lockedAt = (...pairs: ReadonlyArray<readonly [cap: number, locked: number]>) => pairs.map(([cap, locked]) => ({ cap: usd(cap), locked: usd(locked) }));
const vault = { exists: true, locks: false, startedEarlier: true, startRead: true, free: usd(0), openLocked: usd(0) };
const january: FundFacts = { display: "PointsOnly", months: caps(0, 1000, 1000, 1000), priorOwed: usd(0), walletConfirmed: true, vault, onHolding: false };
const noVault = { ...vault, exists: false };
const locks = { ...vault, locks: true };
const covered: FundFacts = { ...january, vault: { ...locks, free: usd(1000) } };
const lockedJanuary: FundFacts = { ...january, months: lockedAt([0, 0], [1000, 1000], [1000, 0], [1000, 0]), vault: { ...locks, free: usd(1000), openLocked: usd(1000) } };
const midMonth: FundFacts = { ...january, months: caps(200, 1000, 1000, 1000), vault: { ...vault, startedEarlier: false } };

const month = (text: string) => parsePeriod(text) ?? expect.fail(`${text} is not a month`);
const address = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const projectWith = (reward: object, recorded: ReadonlyArray<{ readonly network?: string; readonly vault?: string; readonly kind?: string }> = [{}]) =>
  fundingProjectOf({
    id: "nanoui",
    slug: "nanoui",
    reward: { kind: "monthly-pool", ...reward },
    escrow: { deployments: recorded.map((deployment) => ({ network: "base-mainnet", vault: address, asset: address, owner: address, ...deployment })) },
  }) ?? expect.fail("the project does not decode");
const row = (facts: Partial<FundingVault>): FundingVault => ({ network: "base-mainnet", vault: address, freeBalance: 0n, totalGrossWithdrawn: 0n, ...facts });
const startOf = (text: string, freeBalance = 0n) => ({ period: month(text), freeBalance, totalGrossWithdrawn: 0n, blockTime: periodStartSeconds(month(text)) + 60 });
const thousand = projectWith({ monthlyCapMinor: "1000000000" });
const factsOf = (
  { project = thousand, network = "base", vaultRow, read = "PoolCurrent", nowMs = now }: { project?: FundingProject; network?: Chain; vaultRow?: FundingVault; read?: PoolRead; nowMs?: number },
) => {
  const pool = { monthlyPool: true, deployments: deploymentsOf(project), capFor: (period: Period) => monthlyCapAt(project, period) };
  const funding = poolFunding({ pool, read, vaults: vaultRow === undefined ? [] : [vaultRow], networkPays, nowMs });
  return fundFacts({ project, network, row: vaultRow, funding, walletConfirmed: true, nowMs });
};
const known = (facts: FundFacts | undefined) => facts ?? expect.fail("the facts are not known");

describe("the step the page shows", () => {
  it.each<[string, FundFacts, string]>([
    ["no amount yet", { ...january, months: caps(0, 0, 0, 0) }, "StepAmount"],
    ["no confirmed wallet", { ...january, walletConfirmed: false, vault: noVault }, "StepWallet"],
    ["no vault", { ...january, vault: noVault }, "StepVault"],
    ["an empty vault", january, "StepDeposit"],
    ["one base unit short", { ...january, vault: { ...vault, free: toAmount(999_999_999n) } }, "StepDeposit"],
    ["a covered month", { ...january, vault: { ...vault, free: usd(1000) } }, "StepComplete"],
    ["a covered month still to lock", covered, "StepLock"],
    ["a month locked short of its amount", { ...january, months: lockedAt([0, 0], [1000, 400]), vault: { ...locks, free: usd(1000), openLocked: usd(400) } }, "StepLock"],
    ["a locked month", lockedJanuary, "StepComplete"],
    ["a vault whose wallet is no longer confirmed", { ...january, walletConfirmed: false }, "StepDeposit"],
  ])("%s", (_name, facts, step) => {
    expect(nextStep(facts)).toBe(step);
  });

  it("opens to the owner, and to a sponsor only on an active project with a vault", () => {
    expect(viewerOf(true, false, false)).toBe("FundOwner");
    expect(viewerOf(false, true, true)).toBe("FundSponsor");
    expect(viewerOf(false, false, true)).toBe("FundClosed");
    expect(viewerOf(false, true, false)).toBe("FundClosed");
  });
});

describe("the month and the money it needs", () => {
  it("aims at this month only while it can still count", () => {
    const paid = { ...january, months: caps(200, 1000, 1000, 1000) };
    expect(targetsNow(midMonth)).toBe(true);
    expect(targetsNow(paid)).toBe(false);
    expect(targetsNow({ ...paid, vault: locks })).toBe(true);
    expect(targetsNow({ ...paid, vault: noVault })).toBe(true);
    expect(targetsNow({ ...paid, display: "PoolFunded", vault: locks })).toBe(false);
    expect(targetsNow(january)).toBe(false);
  });

  it("asks for what the vault must hold, less what it holds free", () => {
    expect(missing(january, 3)).toEqual(usd(3000));
    const topUp: FundFacts = { ...january, display: "PoolFunded", months: caps(1000, 1000, 1000, 1000), vault: { ...vault, free: usd(738) } };
    expect(missing(topUp, 1)).toEqual(usd(1262));
    expect(fromAmount(missing({ ...topUp, vault: { ...vault, free: usd(5000) } }, 1))).toBe(0n);
  });

  it("asks each month for its own amount", () => {
    expect(fromAmount(required(midMonth, 3))).toBe(2_200_000_000n);
    expect(fromAmount(required({ ...january, months: caps(0, 1000, 0, 0) }, 3))).toBe(1_000_000_000n);
  });

  it("asks nothing again for a locked month, and lets one month's lock cover no other", () => {
    const full: FundFacts = { ...january, display: "PoolFunded", months: lockedAt([1000, 1000], [1000, 1000], [1000, 1000], [1000, 1000]), vault: { ...locks, free: usd(4000), openLocked: usd(4000) } };
    expect(fromAmount(missing(full, 3))).toBe(0n);
    const over: FundFacts = { ...january, months: lockedAt([0, 0], [500, 900], [500, 0], [500, 0]), vault: { ...locks, free: usd(900), openLocked: usd(900) } };
    expect(fromAmount(missing(over, 1))).toBe(0n);
    expect(fromAmount(missing(over, 3))).toBe(1_000_000_000n);
    const partly: FundFacts = { ...january, display: "PoolFunded", months: lockedAt([500, 200], [1000, 400], [1000, 0], [1000, 0]), vault: { ...locks, free: usd(900), openLocked: usd(600) } };
    expect(fromAmount(missing(partly, 1))).toBe(600_000_000n);
  });

  it("keeps last month's unpaid amount in a vault without locks", () => {
    const early = Date.parse("2027-01-02T00:00:00Z");
    const after = (free: bigint) => known(factsOf({ vaultRow: row({ freeBalance: free, monthStarts: [startOf("2026-12"), startOf("2027-01", free)] }), nowMs: early }));
    const short = after(2_000_000_000n);
    expect(short.display).toBe("PoolFunded");
    expect(fromAmount(missing(short, 1))).toBe(1_000_000_000n);
    expect(nextStep(short)).toBe("StepDeposit");
    expect(nextStep(after(3_000_000_000n))).toBe("StepComplete");
    expect(fromAmount(missing({ ...lockedJanuary, priorOwed: usd(1000) }, 1))).toBe(0n);
  });

  it("aims at an unfunded January in a vault that was there before it, and says from which day it counts until the 12th", () => {
    const vaultRow = (free: bigint) => row({ freeBalance: free, monthStarts: [startOf("2026-12"), startOf("2027-01")] });
    const early = Date.parse("2027-01-06T12:00:00Z");
    const empty = known(factsOf({ vaultRow: vaultRow(0n), nowMs: early }));
    expect(targetsNow(empty)).toBe(true);
    expect(fromAmount(missing(empty, 1))).toBe(1_000_000_000n);
    expect(deadlineText(empty, early, "UTC")).toBe("January counts from January 12 once the full amount is in.");
    const paidIn = toldOf({ facts: known(factsOf({ vaultRow: vaultRow(1_000_000_000n), nowMs: early })), asset: undefined, nowMs: early, timeZone: "UTC" });
    expect(paidIn.thisMonth).toEqual({ text: "The money is in. January counts from January 12.", funded: false });
    const live = Date.parse("2027-01-12T00:00:00Z");
    expect(known(factsOf({ vaultRow: vaultRow(1_000_000_000n), nowMs: live })).display).toBe("PoolFunded");
    expect(deadlineText(known(factsOf({ vaultRow: vaultRow(0n), nowMs: live })), live, "UTC")).toBe("January counts as soon as the full amount is in.");
  });

  it("asks a vault with locks for no lock once holding counts, and keeps last month's unpaid amount in it", () => {
    const live = Date.parse("2027-02-01T12:00:00Z");
    const pledges = [{ period: month("2027-01"), amount: 400_000_000n, open: true }];
    const february = (free: bigint) => known(factsOf({ vaultRow: row({ freeBalance: free, openPledgedGross: 400_000_000n, pledges, monthStarts: [startOf("2027-01"), startOf("2027-02")] }), nowMs: live }));
    const short = february(1_500_000_000n);
    expect(short.display).toBe("PointsOnly");
    expect(fromAmount(missing(short, 1))).toBe(500_000_000n);
    expect(nextStep(short)).toBe("StepDeposit");
    const held = february(2_000_000_000n);
    expect(held.display).toBe("PoolFunded");
    expect(nextStep(february(3_000_000_000n))).toBe("StepComplete");
  });

  it("stays exact for a token with 18 decimals", () => {
    const cap = 530_000_000_000_000_000_000_001n;
    const months = [0n, cap, cap, cap].map((amount) => ({ cap: toAmount(amount), locked: toAmount(0n) }));
    expect(fromAmount(missing({ ...january, months, vault: { ...vault, free: toAmount(1n) } }, 3))).toBe(cap * 3n - 1n);
  });
});

describe("the facts read from the project and its vault", () => {
  it("takes the amounts of this month and the three after it, and the vault's start and free funds", () => {
    const project = projectWith({ monthlyCapMinor: "1000000000", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "0" }] });
    expect(factsOf({ project, vaultRow: row({ freeBalance: 738_000_000n, monthStarts: [startOf("2026-12")] }) })).toEqual({ ...january, vault: { ...vault, startedEarlier: false, free: usd(738) } });
    expect(factsOf({ project, vaultRow: row({ monthStarts: [startOf("2026-11"), startOf("2026-12")] }) })).toEqual(january);
    expect(known(factsOf({ project, vaultRow: row({ monthStarts: [startOf("2026-11")] }) })).vault).toEqual({ ...vault, startRead: false });
  });

  it("reads each month's lock", () => {
    const pledges = [
      { period: month("2026-12"), amount: 200_000_000n, open: true },
      { period: month("2027-02"), amount: 300_000_000n, open: true },
    ];
    const facts = known(factsOf({ project: projectWith({ monthlyCapMinor: "300000000" }), vaultRow: row({ freeBalance: 500_000_000n, openPledgedGross: 500_000_000n, pledges }) }));
    expect(facts.months).toEqual(lockedAt([300, 200], [300, 0], [300, 300], [300, 0]));
    expect(facts.vault).toEqual({ exists: true, locks: true, startedEarlier: false, startRead: false, free: usd(500), openLocked: usd(500) });
  });

  it.each<PoolRead>(["PoolLoading", "PoolStale", "PoolFailed"])("knows nothing about a recorded vault while the funding read is %s", (read) => {
    expect(factsOf({ vaultRow: row({ freeBalance: 1_000_000_000n }), read })).toBeUndefined();
  });

  it("knows nothing about a recorded vault without its reading or its balance", () => {
    expect(factsOf({})).toBeUndefined();
    expect(factsOf({ vaultRow: row({ freeBalance: null }) })).toBeUndefined();
  });

  it.each<PoolRead>(["PoolCurrent", "PoolLoading", "PoolFailed"])("still guides a project without a vault while the funding read is %s", (read) => {
    const facts = known(factsOf({ project: projectWith({ monthlyCapMinor: "1000000000" }, []), read }));
    expect(facts.vault).toEqual({ ...noVault, startedEarlier: false, startRead: false });
    expect(nextStep(facts)).toBe("StepVault");
  });

  // spec/frontend/fundPool.md, "Saving the amount changes the reward alone"
  it("counts no amount on a network where pools are not paid while there is no vault", () => {
    const project = projectWith({ monthlyCapMinor: "1000000000" }, []);
    expect(nextStep(known(factsOf({ project, network: "ethereum" })))).toBe("StepAmount");
    expect(nextStep(known(factsOf({ project, network: "solana" })))).toBe("StepVault");
  });

  // spec/frontend/fundPool.md, "Saving the amount changes the reward alone"
  it("offers a pool exactly the networks where pools are paid, and a bounty all of them", () => {
    expect(poolChains.map(([chain]) => chain)).toEqual(rewardChains.map(([chain]) => chain).filter((chain) => networkPays(MAINNETS[chain])));
    expect([poolChains.some(([chain]) => chain === "ethereum"), rewardChains.some(([chain]) => chain === "ethereum")]).toEqual([false, true]);
    const errorOn = (fundingMode: string, settlementChain: string) => proposalErrors({ ...emptyProposal, fundingMode, settlementChain }).settlementChain;
    expect([errorOn("monthly", "ethereum"), errorOn("monthly", "base"), errorOn("bounty", "ethereum")]).toEqual(["Pools are not paid on Ethereum. Choose another network.", undefined, undefined]);
  });

  it("guides a project with at most one recorded paying vault", () => {
    expect(guidable(projectWith({}, []))).toBe(true);
    expect(guidable(projectWith({}))).toBe(true);
    expect(guidable(projectWith({}, [{}, { vault: other, kind: "prize" }]))).toBe(true);
    expect(guidable(projectWith({}, [{}, { vault: other, network: "ethereum-mainnet" }]))).toBe(!networkPays("ethereum-mainnet"));
    expect(guidable(projectWith({}, [{}, { vault: other }]))).toBe(false);
    expect(guidable(projectWith({}, [{}, { vault: other, network: "robinhood-mainnet" }]))).toBe(false);
  });
});

describe("the deadline", () => {
  it("names the viewer's own day and hour", () => {
    expect(deadlineText(january, now, "America/New_York")).toBe("Deposit by December 31, 7:00 PM for January to count.");
    expect(deadlineText({ ...january, vault: locks }, now, "America/New_York")).toBe("Deposit by December 31, 7:00 PM, then come back at that time to lock January.");
    expect(deadlineText(january, now, "UTC")).toBe("Deposit by January 1, 12:00 AM for January to count.");
    expect(deadlineText(january, now, "Asia/Kolkata")).toBe("Deposit by January 1, 5:30 AM for January to count.");
    expect(deadlineText(january, Date.parse("2027-06-30T23:59:59Z"), "America/New_York")).toBe("Deposit by June 30, 8:00 PM for July to count.");
    expect(targetPeriod(january, now)).toBe(202701);
  });

  it("has no deadline while this month can still count", () => {
    expect(targetPeriod(midMonth, now)).toBe(202612);
    expect(deadlineText(midMonth, now, "America/New_York")).toBe("December counts as soon as the full amount is in.");
    expect(deadlineText({ ...midMonth, vault: noVault }, now, "America/New_York")).toBe("December can still count.");
    expect(deadlineText({ ...midMonth, vault: locks }, now, "America/New_York")).toBe("Lock December for it to count.");
  });

  it("asks the owner back once the money is in and the month has not begun", () => {
    expect(lockOpensText(covered, now, "America/New_York")).toBe("The money is in. Come back on December 31, 7:00 PM to lock January.");
    expect(lockOpensText({ ...january, vault: locks }, now, "America/New_York")).toBeUndefined();
    expect(lockOpensText({ ...january, vault: { ...vault, free: usd(1000) } }, now, "America/New_York")).toBeUndefined();
    expect(lockOpensText({ ...covered, months: caps(200, 1000, 1000, 1000) }, now, "America/New_York")).toBeUndefined();
    expect(lockOpensText(lockedJanuary, now, "America/New_York")).toBeUndefined();
  });
});

const usdc = { network: "base", kind: "stablecoin", address: other, symbol: "USDC", decimals: 6 } as const;
const told = (facts: FundFacts, newVaults?: "NewVaultsHaveLocks") => toldOf({ facts, asset: usdc, nowMs: now, timeZone: "America/New_York", newVaults });
const detailOf = (facts: FundFacts, id: string) => told(facts).steps.find((step) => step.id === id)?.detail;

describe("what the page says", () => {
  const funded: FundFacts = { ...january, display: "PoolFunded", months: caps(1000, 1000, 1000, 1000), vault: { ...vault, free: usd(1000) } };

  // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
  it("a funded month comes first and the next one is a choice", () => {
    const shown = told(funded);
    expect([shown.thisMonth, shown.position, shown.heading, shown.stopHere, detailOf(funded, "StepDeposit")]).toEqual([
      { text: "December is funded.", funded: true },
      "Next: January",
      "Deposit for January",
      "You can stop here and come back before December 31, 7:00 PM.",
      "1,000 USDC more for January",
    ]);
    expect(stopHereText(january, now, "America/New_York")).toBeUndefined();
  });

  // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
  it("a running month whose money is in is being checked, never ready", () => {
    const first: FundFacts = { ...midMonth, vault: { ...vault, startedEarlier: false, startRead: false, free: usd(200) } };
    const earlier: FundFacts = { ...midMonth, vault: { ...vault, startRead: false, free: usd(200) } };
    for (const facts of [first, earlier]) {
      expect([saysChecking(facts), saysReady(facts), told(facts).thisMonth, told(facts).ready]).toEqual([true, false, { text: "The money is in. December is being checked.", funded: false }, undefined]);
    }
    expect([told(first).position, told(earlier).heading]).toEqual(["All steps are done", "Deposit for January"]);
    expect(saysChecking({ ...earlier, vault: { ...vault, startRead: false, free: usd(199) } })).toBe(false);
    expect(saysChecking({ ...earlier, vault: { ...vault, free: usd(200) } })).toBe(false);
  });

  // spec/frontend/fundPool.md, "The page shows the first unfinished step"
  it("names the month a first deposit covers, and counts the steps only once they are known", () => {
    expect([detailOf(midMonth, "StepAmount"), detailOf(midMonth, "StepDeposit")]).toEqual(["200 USDC a month on Base, covers December", "200 USDC for December"]);
    expect(detailOf(january, "StepAmount")).toBe("1,000 USDC a month on Base, from January");
    const vaultless = { ...january, vault: noVault };
    expect([told(vaultless).position, told(vaultless, "NewVaultsHaveLocks").position, told(january).position, told({ ...january, vault: locks }).position]).toEqual(["Step 3", "Step 3 of 5", "Step 4 of 4", "Step 4 of 5"]);
    expect(told(vaultless, "NewVaultsHaveLocks").deadline).toBe("Deposit by December 31, 7:00 PM, then come back at that time to lock January.");
  });

  // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
  it("names its suggestions after the months they pay for", () => {
    expect(suggestionsOf(january, 6, now)).toEqual([{ label: "January", amount: "1000" }, { label: "January to March", amount: "3000" }]);
  });

  // spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
  it("a finished page says what happens when the month begins", () => {
    const shown = told({ ...january, vault: { ...vault, free: usd(1000) } });
    expect([shown.heading, shown.ready, shown.undone]).toEqual(["Ready for January", "When January starts, the pool shows as funded and work merged that month shares it.", "Withdrawing before January begins would undo this."]);
  });
});

// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
describe("the sponsor's link", () => {
  const asked = (facts: FundFacts, linked: 1 | 3) => sponsorTold({ facts, asset: usdc, nowMs: now, timeZone: "America/New_York", linked });

  it("carries one or three months, and reads anything else as one", () => {
    expect([sponsorLink("nanoui", 1), sponsorLink("nanoui", 3)]).toEqual(["/projects/nanoui/fund?months=1", "/projects/nanoui/fund?months=3"]);
    expect(["?months=1", "?months=3", "", "?months=2", "?months=12", "?months=-3", "?months=3.0", "?months=many", "?months=33333", "?months="].map(linkedMonths)).toEqual([1, 3, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it("asks for what is missing for the link's months", () => {
    expect([asked(january, 1).amount, asked(january, 3).amount]).toEqual(["1,000 USDC for January", "3,000 USDC for January to March"]);
    expect(asked({ ...january, vault: { ...vault, free: usd(400) } }, 3)).toMatchObject({ ask: "SponsorPays", amount: "2,600 USDC for January to March", monthly: "1,000 USDC a month on Base", deadline: "Deposit by December 31, 7:00 PM for January to count.", awaitsLock: false });
    expect(suggestionsOf(january, 6, now, [3])).toEqual([{ label: "January to March", amount: "3000" }]);
  });

  it("suggests nothing for a covered link, and never calls it funded by itself", () => {
    const full = { ...january, vault: { ...vault, free: usd(1000) } };
    expect(asked(full, 1)).toMatchObject({ ask: "SponsorCovered", covered: "January is covered. You can still add to the pool.", deadline: undefined, funded: undefined });
    expect(asked(full, 3).ask).toBe("SponsorPays");
    expect(asked({ ...january, vault: { ...vault, free: usd(3000) } }, 3).covered).toBe("January to March are covered. You can still add to the pool.");
    expect(asked({ ...january, display: "PoolFunded", months: caps(1000, 1000, 1000, 1000) }, 1)).toMatchObject({ funded: "December is funded.", amount: "2,000 USDC for January" });
  });

  it("takes no money for a month without an amount", () => {
    expect(asked({ ...january, months: caps(0, 0, 1000, 1000) }, 3)).toMatchObject({ ask: "SponsorNoAmount", month: "January", covered: undefined, deadline: undefined });
  });

  it("says who still has to lock, and promises no more for a running month", () => {
    const locking = { ...january, vault: locks };
    expect(asked(locking, 1)).toMatchObject({ awaitsLock: true, deadline: "Deposit by December 31, 7:00 PM for January to count." });
    expect([asked(lockedJanuary, 1).awaitsLock, asked(lockedJanuary, 3).awaitsLock]).toEqual([false, true]);
    expect(asked({ ...midMonth, vault: locks }, 1).deadline).toBe("December can still count.");
    expect(asked(midMonth, 1).deadline).toBe("December counts as soon as the full amount is in.");
  });

  it("gives no deadline once the first month is covered, and names the months the money is for", () => {
    const held = (free: number) => asked({ ...january, vault: { ...vault, free: usd(free) } }, 3);
    expect(held(1000)).toEqual({
      ask: "SponsorPays",
      months: "February to March",
      month: "January",
      amount: "2,000 USDC for February to March",
      monthly: "1,000 USDC a month on Base",
      covered: "January is covered. This money is for February to March.",
      besides: undefined,
      deadline: undefined,
      funded: undefined,
      awaitsLock: false,
    });
    expect(held(2000)).toMatchObject({ amount: "1,000 USDC for March", covered: "January to February are covered. This money is for March.", deadline: undefined });
    expect(held(999)).toMatchObject({ amount: "2,001 USDC for January to March", covered: undefined, deadline: "Deposit by December 31, 7:00 PM for January to count." });
  });

  it("names only months that have an amount", () => {
    const gap = { ...january, months: caps(0, 1000, 0, 1000) };
    expect(asked({ ...gap, vault: { ...vault, free: usd(2000) } }, 3).covered).toBe("January and March are covered. You can still add to the pool.");
    expect(asked({ ...january, months: caps(0, 1000, 0, 0), vault: { ...vault, free: usd(1000) } }, 3).covered).toBe("January is covered. You can still add to the pool.");
    expect(asked(gap, 3).amount).toBe("2,000 USDC for January and March");
  });

  it("says what an amount above the named months keeps covered", () => {
    const running = { ...january, display: "PoolFunded" as const, months: caps(1000, 1000, 1000, 1000) };
    expect([asked(january, 1).besides, asked(running, 1).amount, asked(running, 1).besides]).toEqual([undefined, "2,000 USDC for January", "1,000 USDC of it keeps December covered."]);
    expect(asked({ ...running, priorOwed: usd(300) }, 1).besides).toBe("1,300 USDC of it keeps December and November's unpaid amount covered.");
    expect(asked({ ...january, priorOwed: usd(300) }, 3)).toMatchObject({ amount: "3,300 USDC for January to March", besides: "300 USDC of it keeps November's unpaid amount covered." });
    expect(asked({ ...running, vault: { ...vault, free: usd(1000) } }, 1).besides).toBeUndefined();
  });
});

// spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
describe("a public deposit and the project it was reviewed against", () => {
  const [deployment] = deploymentsOf(thousand);
  const standing = (now: FundingProject, active = true) => standingOf(thousand, deployment ?? expect.fail("no vault"), month("2026-12"), { active, project: now });

  it("stands only while the project is active with the same vault and amounts", () => {
    expect(standing(projectWith({ monthlyCapMinor: "1000000000" }))).toBe("StandsAsReviewed");
    expect(standing(thousand, false)).toBe("ProjectClosed");
    expect(standing(projectWith({ monthlyCapMinor: "1000000000" }, [{ vault: other }]))).toBe("VaultReplaced");
    expect(standing(projectWith({ monthlyCapMinor: "2000000000" }))).toBe("AmountChanged");
    expect(standing(projectWith({ monthlyCapMinor: "1000000000", cycleCaps: [{ cycleId: "2027-02", monthlyCapMinor: "5" }] }))).toBe("AmountChanged");
    expect(standing(projectWith({ monthlyCapMinor: "1000000000", kind: "external-prize-share" }))).toBe("AmountChanged");
  });
});
