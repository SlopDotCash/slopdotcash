// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"; spec/slopbot/categories.md, "The verdict schema has ten categories and the PRD table names their actions"
import { githubUserIdFromNodeId } from "@repo/backend/nodeId";
import type { LeaderboardSnapshot, ProfileRecord, RepositoryRegistry } from "@repo/points/client";
import type { CycleContributor, CycleIndexEntry, DirectTransfer, PublicVaultPayment } from "@repo/settlement/client";
import { parseBaseUnits } from "@repo/settlement/kernels/amounts";
import { isNetworkKey, NETWORKS } from "@repo/settlement/kernels/networks";
import type { Tier } from "../../platform/config.vibe";
import type { ProfileActor, ProfileActorSource } from "../../projections/profile.ts";
import { type ProjectCycleView, type ProjectTerms, projectCycleViews } from "../../projections/projectView.ts";
import { type GlobalStanding, globalStandings, penaltyAppliedThirds } from "../../projections/standings.ts";
import type { RegistryBoot } from "../../reads/registry.vibe";

export interface MembershipFacts {
  readonly actor: ProfileActorSource;
}

export interface CycleShare {
  readonly contributor: CycleContributor;
  readonly cycle: CycleIndexEntry;
}

export interface MoneyParts {
  readonly tier: Tier;
  readonly direct: ReadonlyArray<DirectTransfer> | undefined;
  readonly vault: ReadonlyArray<PublicVaultPayment> | undefined;
}

export type ProjectTermsOf = (boot: RegistryBoot) => ReadonlyArray<ProjectTerms>;

export interface SnapshotStandings {
  readonly views: ReadonlyArray<ProjectCycleView>;
  readonly global: ReadonlyArray<GlobalStanding>;
  readonly applied: ReadonlyMap<string, number>;
  readonly appliedFor: (journalApplied?: ReadonlyMap<string, number>) => ReadonlyMap<string, number>;
}

export const shownRecords = 5;

export const penaltyLabels: Readonly<Record<string, string>> = {
  spam: "Spam",
  scam: "Scam",
  busywork: "Rule violation",
  gaming: "Rule violation",
  missing_evidence: "Missing PR evidence",
};

const avatarActor = /^https:\/\/avatars\.githubusercontent\.com\/u\/(\d+)(?:\?|$)/u;

/** @throws {never} */
export function currentActors(snapshot: LeaderboardSnapshot, views: ReadonlyArray<ProjectCycleView>, signedIn: ProfileActorSource | undefined): ReadonlyArray<ProfileActorSource> {
  return [
    ...(signedIn ? [signedIn] : []),
    ...snapshot.leaders.map((leader) => leader.actor),
    ...(snapshot.reviewExclusions ?? []).flatMap((exclusion) => (exclusion.reviewer?.kind.trim().toLowerCase() === "user" ? [exclusion.reviewer] : [])),
    ...views.flatMap((view) => [...view.leaders.map((leader) => leader.actor), ...view.opportunities.map((opportunity) => opportunity.actor)]),
  ];
}

/** @throws {never} */
export function githubIdOf(actor: Pick<ProfileActor, "id" | "avatarUrl">): string | undefined {
  const id = actor.id.trim();
  if (/^[1-9]\d*$/u.test(id)) return id;
  const decoded = githubUserIdFromNodeId(id);
  if (decoded > 0n) return decoded.toString();
  return avatarActor.exec(actor.avatarUrl.trim())?.[1];
}

/** @throws {never} */
export function cycleShares(cycles: ReadonlyArray<CycleIndexEntry>, actorId: string): ReadonlyArray<CycleShare> {
  return cycles
    .flatMap((cycle) => cycle.contributors.filter((contributor) => contributor.actor.id.trim() === actorId.trim()).map((contributor) => ({ contributor, cycle })))
    .sort((left, right) => right.cycle.cycleId.localeCompare(left.cycle.cycleId));
}

/** @throws {never} */
function minor(value: string): bigint {
  return parseBaseUnits(value) ?? 0n;
}

/** @throws {never} */
function usdMicro(payment: PublicVaultPayment, tier: Tier): boolean {
  if (!isNetworkKey(payment.network)) return false;
  const network = NETWORKS[payment.network];
  if (network.testnet && tier.trim().toLowerCase() !== "staging") return false;
  const assetAddress = payment.assetAddress.trim();
  const evm = assetAddress.startsWith("0x");
  return payment.assetDecimals === 6 && network.assets.some((asset) => asset.decimals === 6 && (evm ? asset.address.toLowerCase() === assetAddress.toLowerCase() : asset.address === assetAddress));
}

/** @throws {never} */
export function moneyReceived({ tier, direct, vault }: MoneyParts): bigint | undefined {
  if (direct === undefined || vault === undefined) return undefined;
  const fromDirect = direct.reduce((sum, payment) => sum + minor(payment.amountMicro), 0n);
  const fromVault = vault.reduce((sum, payment) => sum + (usdMicro(payment, tier) ? minor(payment.netBase) : 0n), 0n);
  return fromDirect + fromVault;
}

/** @throws {never} */
export function censusMatches(people: ReadonlyArray<ProfileRecord>, login: string, actorId: string | undefined): ReadonlyArray<ProfileRecord> {
  const wantedId = actorId?.trim();
  return people.filter((person) => (wantedId ? person.id.trim() === wantedId : person.login.trim().toLowerCase() === login.trim().toLowerCase()));
}

/** @throws {never} */
export function shortAddress(address: string): string {
  const recorded = address.trim();
  return `${recorded.slice(0, 4)}…${recorded.slice(-4)}`;
}

/** @throws {never} */
export function snapshotStandings(snapshot: LeaderboardSnapshot, payment: LeaderboardSnapshot | undefined, registry: RepositoryRegistry, projects: ReadonlyArray<ProjectTerms>, cycles: ReadonlyArray<CycleIndexEntry>): SnapshotStandings | undefined {
  try {
    const views = projectCycleViews({ snapshot, payment, registry, projects });
    const request = { snapshot, registry, projects, views, cycles };
    return {
      views,
      global: globalStandings(request),
      applied: penaltyAppliedThirds(request),
      appliedFor: (journalApplied) => penaltyAppliedThirds(request, journalApplied),
    };
  } catch {
    return undefined;
  }
}
