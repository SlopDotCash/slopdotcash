// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"; spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "The amount to deposit covers what the vault must hold for the month to count"; spec/frontend/fundPool.md, "Funding aims at this month only while it can still count, and otherwise at the next one"; spec/frontend/fundPool.md, "A deadline is midnight UTC on the 1st, told in the viewer's own time"
import { fromAmount, toAmount } from "@repo/settlement/kernels/amounts";
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { describe, expect, it } from "vitest";
import { type FundFacts, missing, nextStep, required, targetsNow, viewerOf } from "../gen/frontend__fundPool.ts";
import type { FundingVault } from "../src/kernels/poolFunding.ts";
import { deadlineText, fundFacts, lockOpensText, targetPeriod } from "../src/screens/funding/pool/facts.ts";
import { fundingProjectOf } from "../src/screens/funding/vault/project.schema.ts";

const usd = (n: number) => toAmount(BigInt(n) * 1_000_000n);
const now = Date.parse("2026-12-24T17:00:00Z");
const vault = { exists: true, locks: false, startedEarlier: true, free: usd(0), openLocked: usd(0), lockedNow: usd(0), lockedTarget: usd(0) };
const january = { display: "PointsOnly", capNow: usd(0), capNext: usd(1000), walletConfirmed: true, vault } as const;
const noVault = { ...vault, exists: false };
const locks = { ...vault, locks: true };

const month = (text: string) => parsePeriod(text) ?? expect.fail(`${text} is not a month`);
const address = "0x1111111111111111111111111111111111111111";
const projectWith = (reward: object, vaults: ReadonlyArray<string> = [address]) =>
  fundingProjectOf({
    id: "nanoui",
    slug: "nanoui",
    reward: { kind: "monthly-pool", ...reward },
    escrow: { deployments: vaults.map((recorded) => ({ network: "base-mainnet", vault: recorded, asset: address, owner: address })) },
  }) ?? expect.fail("the project does not decode");
const row = (facts: Partial<FundingVault>): FundingVault => ({ network: "base-mainnet", vault: address, freeBalance: 0n, ...facts });
const startOf = (text: string) => ({ period: month(text), freeBalance: 0n, totalGrossWithdrawn: 0n, blockTime: 0 });

describe("the step the page shows", () => {
  it.each<[string, FundFacts, string]>([
    ["no amount yet", { ...january, capNext: usd(0) }, "StepAmount"],
    ["no confirmed wallet", { ...january, walletConfirmed: false, vault: noVault }, "StepWallet"],
    ["no vault", { ...january, vault: noVault }, "StepVault"],
    ["an empty vault", january, "StepDeposit"],
    ["one base unit short", { ...january, vault: { ...vault, free: toAmount(999_999_999n) } }, "StepDeposit"],
    ["a covered month", { ...january, vault: { ...vault, free: usd(1000) } }, "StepComplete"],
    ["a covered month still to lock", { ...january, vault: { ...locks, free: usd(1000) } }, "StepLock"],
    ["a month locked short of its amount", { ...january, vault: { ...locks, free: usd(1000), openLocked: usd(400), lockedTarget: usd(400) } }, "StepLock"],
    ["a locked month", { ...january, vault: { ...locks, free: usd(1000), openLocked: usd(1000), lockedTarget: usd(1000) } }, "StepComplete"],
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
    expect(targetsNow({ ...january, capNow: usd(200), vault: { ...vault, startedEarlier: false } })).toBe(true);
    expect(targetsNow({ ...january, capNow: usd(200) })).toBe(false);
    expect(targetsNow({ ...january, capNow: usd(200), vault: locks })).toBe(true);
    expect(targetsNow({ ...january, capNow: usd(200), vault: noVault })).toBe(true);
    expect(targetsNow({ ...january, capNow: usd(200), display: "PoolFunded", vault: locks })).toBe(false);
    expect(targetsNow(january)).toBe(false);
  });

  it("asks for what the vault must hold, less what it holds free", () => {
    expect(missing(january, 3)).toEqual(usd(3000));
    const topUp: FundFacts = { ...january, display: "PoolFunded", capNow: usd(1000), vault: { ...vault, free: usd(738) } };
    expect(missing(topUp, 1)).toEqual(usd(1262));
    expect(fromAmount(missing({ ...topUp, vault: { ...vault, free: usd(5000) } }, 1))).toBe(0n);
    expect(fromAmount(required({ ...january, capNow: usd(200), vault: { ...vault, startedEarlier: false } }, 2))).toBe(400_000_000n);
  });

  it("keeps locked money apart and never asks twice for a locked month", () => {
    const locked: FundFacts = { ...january, display: "PoolFunded", capNow: usd(500), vault: { ...locks, free: usd(900), openLocked: usd(900), lockedNow: usd(500), lockedTarget: usd(400) } };
    expect(fromAmount(missing(locked, 1))).toBe(600_000_000n);
    expect(fromAmount(missing(locked, 3))).toBe(2_600_000_000n);
    expect(fromAmount(missing({ ...locked, vault: { ...locked.vault, openLocked: usd(400), lockedNow: usd(200) } }, 1))).toBe(400_000_000n);
  });

  it("stays exact for a token with 18 decimals", () => {
    const cap = 530_000_000_000_000_000_000_001n;
    const facts: FundFacts = { ...january, capNext: toAmount(cap), vault: { ...vault, free: toAmount(1n) } };
    expect(fromAmount(missing(facts, 3))).toBe(cap * 3n - 1n);
  });
});

describe("the facts read from the project and its vault", () => {
  const read = (project: Parameters<typeof fundFacts>[0]["project"], vaultRow: FundingVault | undefined, display: FundFacts["display"] = "PointsOnly") =>
    fundFacts({ project, row: vaultRow, display, walletConfirmed: true, nowMs: now });

  it("takes this month's and next month's amounts, and the vault's start and free funds", () => {
    const project = projectWith({ monthlyCapMinor: "1000000000", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "0" }] });
    expect(read(project, row({ freeBalance: 738_000_000n, monthStarts: [startOf("2026-12")] }))).toEqual({
      ...january,
      vault: { ...vault, startedEarlier: false, free: usd(738) },
    });
    expect(read(project, row({ freeBalance: null, monthStarts: [startOf("2026-11"), startOf("2026-12")] }))).toEqual(january);
    expect(read(projectWith({}, []), undefined)).toEqual({ ...january, capNext: usd(0), vault: { ...noVault, startedEarlier: false } });
  });

  it("reads the locks of the month it aims at", () => {
    const pledges = [
      { period: month("2026-12"), amount: 200_000_000n, open: true },
      { period: month("2027-01"), amount: 300_000_000n, open: true },
    ];
    const vaultRow = row({ freeBalance: 500_000_000n, openPledgedGross: 500_000_000n, pledges });
    const project = projectWith({ monthlyCapMinor: "300000000" });
    expect(read(project, vaultRow).vault).toEqual({ exists: true, locks: true, startedEarlier: false, free: usd(500), openLocked: usd(500), lockedNow: usd(200), lockedTarget: usd(200) });
    expect(read(project, vaultRow, "PoolFunded").vault.lockedTarget).toEqual(usd(300));
  });

  it("treats a recorded vault with no reading as existing", () => {
    expect(read(projectWith({ monthlyCapMinor: "1000000000" }), undefined).vault.exists).toBe(true);
  });
});

describe("the deadline", () => {
  it("names the viewer's own day and hour", () => {
    expect(deadlineText(january, now, "America/New_York")).toBe("Deposit by December 31, 7:00 PM for January to count.");
    expect(deadlineText({ ...january, vault: locks }, now, "America/New_York")).toBe("Deposit and lock by December 31, 7:00 PM for January to count from its first day.");
    expect(deadlineText(january, now, "UTC")).toBe("Deposit by January 1, 12:00 AM for January to count.");
    expect(deadlineText(january, now, "Asia/Kolkata")).toBe("Deposit by January 1, 5:30 AM for January to count.");
    expect(deadlineText(january, Date.parse("2027-06-30T23:59:59Z"), "America/New_York")).toBe("Deposit by June 30, 8:00 PM for July to count.");
    expect(targetPeriod(january, now)).toBe(202701);
  });

  it("has no deadline while this month can still count", () => {
    const mid: FundFacts = { ...january, capNow: usd(200), vault: { ...vault, startedEarlier: false } };
    expect(targetPeriod(mid, now)).toBe(202612);
    expect(deadlineText(mid, now, "America/New_York")).toBe("Funds count as soon as they arrive.");
    expect(deadlineText({ ...mid, vault: locks }, now, "America/New_York")).toBe("Lock this month for it to count.");
  });

  it("asks the owner back once the money is in and the month has not begun", () => {
    const covered: FundFacts = { ...january, vault: { ...locks, free: usd(1000) } };
    expect(lockOpensText(covered, now, "America/New_York")).toBe("The money is in. Come back on December 31, 7:00 PM to lock January.");
    expect(lockOpensText({ ...january, vault: locks }, now, "America/New_York")).toBeUndefined();
    expect(lockOpensText({ ...january, vault: { ...vault, free: usd(1000) } }, now, "America/New_York")).toBeUndefined();
    expect(lockOpensText({ ...covered, capNow: usd(200) }, now, "America/New_York")).toBeUndefined();
    expect(lockOpensText({ ...covered, vault: { ...locks, free: usd(1000), openLocked: usd(1000), lockedTarget: usd(1000) } }, now, "America/New_York")).toBeUndefined();
  });
});
