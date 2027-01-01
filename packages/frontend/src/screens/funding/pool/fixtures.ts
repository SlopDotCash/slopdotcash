// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
import { toAmount } from "@repo/settlement/kernels/amounts";
import type { FundFacts } from "../../../../gen/frontend__fundPool.ts";
import type { RewardAsset } from "../../../kernels/rewardSummary.ts";
import type { LinkMonths } from "./sponsorLink.ts";
import { sponsorTold, type SponsorTold } from "./sponsorTold.ts";
import { toldOf, type Told } from "./steps.ts";

const asset: RewardAsset = { network: "base", kind: "stablecoin", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6 };
const nowMs = Date.parse("2026-12-10T12:00:00Z");

interface Pool {
  readonly cap?: bigint;
  readonly capNow?: bigint;
  readonly confirmed?: boolean;
  readonly vault?: boolean;
  readonly locks?: boolean;
  readonly free?: bigint;
  readonly funded?: boolean;
  readonly read?: boolean;
}

function factsOf({ cap = 1_000_000_000n, capNow = 0n, confirmed = false, vault = false, locks = false, free = 0n, funded = false, read = true }: Pool): FundFacts {
  const later = { cap: toAmount(cap), locked: toAmount(0n) };
  return {
    display: funded ? "PoolFunded" : "PointsOnly",
    months: [{ cap: toAmount(capNow), locked: toAmount(0n) }, later, later, later],
    priorOwed: toAmount(0n),
    walletConfirmed: confirmed || vault,
    vault: { exists: vault, locks, startedEarlier: false, startRead: read, free: toAmount(free), openLocked: toAmount(0n) },
    onHolding: false,
  };
}

const told = (pool: Pool): Told => toldOf({ facts: factsOf(pool), asset, nowMs, timeZone: "America/New_York" });

export const amountStep = told({ cap: 0n });
export const walletStep = told({});
export const vaultStep = told({ confirmed: true });
export const depositStep = told({ vault: true });
export const lockLater = told({ vault: true, locks: true, free: 1_000_000_000n });
export const lockNow = told({ capNow: 1_000_000_000n, vault: true, locks: true, free: 1_000_000_000n });
export const finished = told({ vault: true, free: 1_000_000_000n });
export const checking = told({ capNow: 1_000_000_000n, vault: true, free: 1_000_000_000n, read: false });
export const nextMonth = told({ capNow: 1_000_000_000n, vault: true, free: 1_000_000_000n, funded: true });
export const running = told({ capNow: 1_000_000_000n, vault: true, free: 2_000_000_000n, funded: true });

const asked = (pool: Pool, linked: LinkMonths): SponsorTold => sponsorTold({ facts: factsOf({ vault: true, ...pool }), asset, nowMs, timeZone: "America/New_York", linked });

export const sponsorAsked = asked({}, 3);
export const sponsorCovered = asked({ free: 1_000_000_000n }, 1);
export const sponsorLocks = asked({ locks: true }, 1);
export const sponsorFunded = asked({ capNow: 1_000_000_000n, free: 1_000_000_000n, funded: true }, 1);
export const sponsorNoAmount = asked({ cap: 0n }, 1);
export const sponsorLater = asked({ free: 1_000_000_000n }, 3);
export const sponsorKeepsMore = asked({ capNow: 1_000_000_000n, funded: true }, 1);
