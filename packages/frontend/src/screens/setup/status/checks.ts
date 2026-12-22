// spec/ui/status.md, "Setup checks never look ready unless they are"; spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"; spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import type { NextAction, ScanCheckState, SetupCheckState, SetupStatus } from "@repo/backend/client";
import { isChain } from "@repo/settlement/kernels/networks";
import type { StatusProps } from "@repo/ui";
import type { SetupStatus as Readiness } from "../../../../gen/frontend__presentation.ts";
import { type AssetKind, assetSymbol } from "../../../kernels/assetText.ts";
import { rewardChains, rewardNetwork } from "../fields/rewardAsset.ts";
import { baseUnits } from "../update/revision.ts";

export const setupStates = {
  ready: { tone: "Positive", icon: "Check", label: "Ready" },
  action_required: { tone: "Caution", icon: "Alert", label: "Action needed" },
  waiting: { tone: "Notice", icon: "Clock", label: "Scanning" },
  retry: { tone: "Caution", icon: "Alert", label: "Unavailable" },
  restricted: { tone: "Negative", icon: "Lock", label: "Closed" },
} as const satisfies Record<SetupStatus["state"], StatusProps["presentation"]>;

export const exemptionLabels = {
  "existing-project": "Exempt",
  "owner-approved-admission": "Owner-approved exemption",
} as const satisfies Record<NonNullable<ScanCheckState["exemptionKind"]>, string>;

/** @throws {never} */
function recordedWord(value: string): string {
  return value.trim().toLowerCase();
}

/** @throws {never} */
export function authorityReadiness({ state: recorded }: SetupCheckState): Readiness {
  const state = recordedWord(recorded);
  return state === "verified" ? "SetupReady" : state === "denied" ? "SetupRefused" : "SetupUnavailable";
}

/** @throws {never} */
export function installationReadiness({ state: recorded }: SetupCheckState): Readiness {
  const state = recordedWord(recorded);
  if (state === "installed") return "SetupReady";
  if (state === "missing") return "SetupMissing";
  return state === "suspended" ? "SetupRefused" : "SetupUnavailable";
}

/** @throws {never} */
export function scanReadiness({ state: recorded }: ScanCheckState): Readiness {
  const state = recordedWord(recorded);
  if (state === "cleared") return "SetupReady";
  if (state === "queued") return "SetupChecking";
  if (state === "unscanned" || state === "stale") return "SetupMissing";
  return state === "quarantined" || state === "banned" ? "SetupRefused" : "SetupUnavailable";
}

/** @throws {never} */
export function scanExemption(scan: ScanCheckState): string | undefined {
  if (scan.exempt !== true) return undefined;
  if (scan.exemptionKind === undefined) return exemptionLabels["existing-project"];
  const kind = recordedWord(scan.exemptionKind);
  return Object.hasOwn(exemptionLabels, kind) ? exemptionLabels[kind as keyof typeof exemptionLabels] : undefined;
}

/** @throws {never} */
export function checksAgain({ kind: recorded }: NextAction): boolean {
  const kind = recordedWord(recorded);
  return kind !== "none" && kind !== "restricted" && kind !== "complete_skill_fields";
}

function coinsOf(network: string | null | undefined) {
  const recorded = network?.trim().toLowerCase();
  const chains = recorded !== undefined && isChain(recorded) ? [recorded] : rewardChains.map(([chain]) => chain);
  return chains.map((chain) => rewardNetwork(chain)).filter((coin) => coin !== undefined);
}

function kindOf(network: string | null | undefined, symbol: string): AssetKind {
  const coins = coinsOf(network);
  const recorded = symbol.trim().toLowerCase();
  if (coins.some((coin) => coin.native.symbol.toLowerCase() === recorded)) return "native";
  return coins.some((coin) => coin.stablecoin.symbol.toLowerCase() === recorded) ? "stablecoin" : "token";
}

function symbolOf(network: string | null | undefined, symbol: string): string {
  const recorded = symbol.trim();
  for (const coin of coinsOf(network)) {
    if (coin.native.symbol.toLowerCase() === recorded.toLowerCase()) return coin.native.symbol;
    if (coin.stablecoin.symbol.toLowerCase() === recorded.toLowerCase()) return coin.stablecoin.symbol;
  }
  return recorded;
}

/** @throws {never} */
export function fundingAmount(minor: string, decimals: number, symbol: string, network: string | null | undefined): string {
  const recordedMinor = minor.trim();
  const recordedSymbol = symbolOf(network, symbol);
  return `${baseUnits(recordedMinor, decimals) ?? recordedMinor} ${assetSymbol({ kind: kindOf(network, recordedSymbol), symbol: recordedSymbol }) ?? recordedSymbol}`;
}
