// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"; spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/poolListing.md, "A monthly pool is listed only in a month its vaults fund, and a funding read that cannot be used lists it on its amount"; spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"; spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"; spec/frontend/poolListing.md, "Each home section orders stablecoin pools by shown monthly amount, then token pools, external prizes and points only, and breaks ties by Featured then registry order"; spec/frontend/projections.md, "A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so"; spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"; spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"; spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"; spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"
import { formatBaseUnits, fromAmount } from "@repo/settlement/kernels/amounts";
import type { Tier } from "../../../gen/backend__projects.ts";
import { fundProjectText, type HomeCard, homeCardLabel, type HomeEntry, homeBefore, homeDescriptionLimit, homeGroup, inProjectsView, type ListingFacts, listedThisMonth as listedThisMonthOf, type ProjectsView, projectsViewOf, projectsViewQuery, shownAmount, unfundedAmountText, unfundedLines, unfundedTarget, type UnfundedLine } from "../../../gen/frontend__poolListing.ts";
import type { ReadStatus } from "../../../gen/frontend__requests.ts";
import { projectImage } from "../../../gen/frontend__presentation.ts";
import { bountyFundingText, type Coverage, displayedAmount, type FundingTag, fundingTag, fundingUnverified, fundingUnverifiedText, type PoolFacts } from "../../../gen/frontend__projections.ts";
import { reviewBudgetShown } from "../../../gen/frontend__views.ts";
import { formatRewardCapDisplay, formatRewardMinor, type PoolCommitment } from "../../kernels/assetText.ts";
import { withoutAmounts } from "../../kernels/ownerText.ts";
import { type CardProject, cardPolicy, hasBountyOverview, hasProjectCardBounty, type SecurityBounty, securityBountyAmountLabel, securityBountyStatusAt } from "../../kernels/rewardSummary.ts";

export interface Shown<T> {
  readonly status: ReadStatus;
  readonly value: T | undefined;
  readonly onRetry?: () => void;
}

export interface ListedRepository {
  readonly id: string;
  readonly aliases?: ReadonlyArray<string>;
}

export interface ListedProject extends CardProject {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly image?: string;
  readonly repositories: ReadonlyArray<ListedRepository>;
  readonly funding: PoolFacts;
  readonly reward: CardProject["reward"] & {
    readonly monthlyCapDisplay: string;
    readonly chain?: string;
    readonly reviewBudget?: PoolCommitment;
    readonly externalOpportunity?: { readonly name?: string; readonly advertisedAmountDisplay?: string };
    readonly cycleCaps?: ReadonlyArray<unknown>;
  };
  readonly securityBounty?: SecurityBounty & { readonly funding: { readonly state: string } };
  readonly escrow?: { readonly deployments: ReadonlyArray<{ readonly network: string }> };
  readonly held?: boolean;
  readonly outOfRotation?: boolean;
  readonly shareLine?: string;
  readonly coverage?: Coverage;
}

export type ShownTag = Exclude<FundingTag, "NoTag">;

export type CardTag = ShownTag | "Unfunded";

export interface CardReward {
  readonly amount: string;
  readonly unit?: string;
  readonly tag?: CardTag;
}

export interface HomeCardView {
  readonly reward: CardReward;
  readonly lines: ReadonlyArray<string>;
  readonly href: string;
}

export const projectsParameter = "projects";

export const projectsViews: ReadonlyArray<ProjectsView> = ["FundedProjects", "AllProjects"];

const prizeCompact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

/** @throws {never} */
export function projectHref(project: Pick<ListedProject, "slug">): string {
  return `/projects/${project.slug}`;
}

/** @throws {never} */
export function offerHref(project: ListedProject): string {
  return hasBountyOverview(project) ? projectHref(project) : `${projectHref(project)}/security`;
}

/** @throws {URIError} */
export function imageOf(project: ListedProject): string {
  const repository = project.repositories[0];
  const owner = (repository?.aliases?.at(-1) ?? repository?.id ?? "").split("/")[0] ?? "";
  return projectImage(project.image ?? "", owner ? `https://avatars.githubusercontent.com/${encodeURIComponent(owner)}?size=96` : "");
}

/** @throws {never} */
export function eligibilityWord(bounty: Pick<SecurityBounty, "eligibility">): string {
  return bounty.eligibility === "critical-loss-of-funds" ? "Critical" : "Finding";
}

/** @throws {never} */
export function bountyFundingLabel(bounty: NonNullable<ListedProject["securityBounty"]>): string {
  return bountyFundingText(bounty.funding.state === "pledged");
}

/** @throws {never} */
export function compactPrizeLabel(label: string): string {
  return label.replace(/\$(\d{1,3}(?:,\d{3})+|\d+)(?![\d,.])/gu, (_amount, digits: string) => prizeCompact.format(BigInt(digits.replaceAll(",", ""))).toLowerCase());
}

/** @throws {never} */
function shownMonth({ funding }: Pick<ListedProject, "funding">): { readonly amount: bigint; readonly tag: FundingTag } {
  return { amount: fromAmount(displayedAmount(funding)), tag: fundingTag(funding) };
}

/** @throws {RangeError} */
function monthAmountDisplay(amount: bigint, asset: ListedProject["rewardAsset"]): string {
  if (asset !== undefined && asset.kind !== "stablecoin") return formatRewardMinor(amount, asset);
  if (amount % 10_000n !== 0n) throw new RangeError("monthly cap must be cent-precise");
  const cents = (amount % 1_000_000n) / 10_000n;
  return `$${formatBaseUnits({ value: amount / 1_000_000n, decimals: 0 })}${cents === 0n ? "" : `.${cents.toString().padStart(2, "0")}`}`;
}

/** @throws {RangeError} */
function configuredDisplay(project: ListedProject, amount: bigint): string {
  const { reward } = project;
  const display = amount === reward.monthlyCapMinor && !reward.cycleCaps?.length ? reward.monthlyCapDisplay : monthAmountDisplay(amount, project.rewardAsset);
  return formatRewardCapDisplay(display, project.rewardAsset);
}

const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

/** @throws {RangeError} */
function vaultedDisplay(project: ListedProject, amount: bigint): string {
  const cap = configuredDisplay(project, amount);
  const kind = project.rewardAsset?.kind;
  if (kind === "token") return cap.replace(/^[\d,]+(?=\s)/u, (digits) => compactNumber.format(BigInt(digits.replaceAll(",", ""))).toLowerCase());
  if (kind !== undefined && kind !== "stablecoin") return cap;
  if (amount % 1_000_000n !== 0n) return cap;
  return prizeCompact.format(amount / 1_000_000n).replace(/K$/u, "k");
}

/** @throws {RangeError} */
export function cardReward(project: ListedProject): CardReward {
  const bounty = hasProjectCardBounty(project, fromAmount(project.funding.amount)) ? project.securityBounty : undefined;
  const month = shownMonth(project);
  if (month.tag === "Vaulted") return { amount: bounty ? securityBountyAmountLabel(bounty) : vaultedDisplay(project, month.amount), unit: "/mo", tag: month.tag };
  if (bounty) return { amount: securityBountyAmountLabel(bounty), unit: `/ ${eligibilityWord(bounty)}` };
  if (project.reward.kind === "external-prize-share") return { amount: "Points", unit: "+ external prize" };
  return { amount: fundingUnverified(project.funding) ? fundingUnverifiedText : "Points only" };
}

/** @throws {RangeError} */
export function cardNote(project: ListedProject): string | undefined {
  const budget = project.reward.reviewBudget;
  return budget && reviewBudgetShown(budget.fundingState === "committed") ? `+${formatRewardMinor(budget.committedMinor)} reviews` : undefined;
}

/** @throws {never} */
export function cardShare(project: ListedProject): string | undefined {
  return shownMonth(project).tag === "Vaulted" || fundingUnverified(project.funding) ? project.shareLine : undefined;
}

/** @throws {RangeError} */
export function cardLines(project: ListedProject): ReadonlyArray<string> {
  return [cardNote(project), cardShare(project)].filter((line) => line !== undefined);
}

/** @throws {never} */
export function ownerDescription({ description, funding, rewardAsset }: Pick<ListedProject, "description" | "funding" | "rewardAsset">): string {
  return funding.monthlyPool && fundingTag(funding) === "NoTag" ? withoutAmounts(description, rewardAsset?.symbol) : description;
}

const descriptionGraphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** @throws {never} */
export function homeDescription(project: Pick<ListedProject, "description" | "funding" | "rewardAsset">): string {
  const description = ownerDescription(project);
  const characters = Array.from(description);
  if (characters.length <= homeDescriptionLimit) return description;
  let shown = "";
  let count = 0;
  for (const { segment } of descriptionGraphemes.segment(description)) {
    const width = Array.from(segment).length;
    if (count + width > homeDescriptionLimit) break;
    shown += segment;
    count += width;
  }
  return `${shown.trimEnd()}...`;
}

/** @throws {RangeError} */
export function sponsorPoolLine(project: ListedProject): string {
  const month = shownMonth(project);
  if (month.tag === "Vaulted") return `${configuredDisplay(project, month.amount)} monthly · in the vault`;
  return fundingUnverified(project.funding) ? fundingUnverifiedText : "Security bounty";
}

/** @throws {never} */
export function openOffers(projects: ReadonlyArray<ListedProject>): ListedProject[] {
  return projects.filter((project) => project.status === "active" && project.held !== true && project.outOfRotation !== true && project.securityBounty !== undefined && securityBountyStatusAt(project.securityBounty) === "open");
}

/** @throws {never} */
function listingOf(project: Pick<CardProject, "securityBounty"> & { readonly funding: PoolFacts }): ListingFacts {
  return { securityOpen: project.securityBounty !== undefined && securityBountyStatusAt(project.securityBounty) === "open", pool: project.funding };
}

/** @throws {never} */
export function listedThisMonth(project: ListedProject): boolean {
  return listedThisMonthOf(listingOf(project));
}

/** @throws {never} */
export function onSponsors(project: ListedProject): boolean {
  return listedThisMonth(project) && project.held !== true && project.outOfRotation !== true;
}

const tiers = { featured: "Featured", community: "Community", retired: "Retired" } as const satisfies Record<ListedProject["listingTier"], Tier>;

/** @throws {never} */
function homeEntry(project: ListedProject): HomeEntry {
  return { policy: cardPolicy(project, fromAmount(project.funding.amount)), tier: tiers[project.listingTier], pool: project.funding };
}

/** @throws {never} */
export function homeProjects<P extends ListedProject>(projects: ReadonlyArray<P>, view: ProjectsView): P[] {
  return projects.filter((project) => inProjectsView(view, homeEntry(project), project.held === true || project.outOfRotation === true));
}

const fundingSection = "funding";

/** @throws {RangeError} */
function unfundedCardView(project: ListedProject): HomeCardView {
  const hasVault = (project.escrow?.deployments.length ?? 0) > 0;
  const text: Record<UnfundedLine, string | undefined> = { ReviewBudgetLine: cardNote(project), FundProjectLine: fundProjectText };
  const lines = unfundedLines(project.reward.reviewBudget?.fundingState === "committed", hasVault).map((line) => text[line]).filter((line) => line !== undefined);
  const href = unfundedTarget(hasVault) === "ProjectFundingSection" ? `${projectHref(project)}#${fundingSection}` : projectHref(project);
  return { reward: { amount: unfundedAmountText, tag: "Unfunded" }, lines, href };
}

/** @throws {RangeError} */
export function homeCardView(project: ListedProject): HomeCardView {
  return homeCardLabel(homeEntry(project)) === "UnfundedCard" ? unfundedCardView(project) : { reward: cardReward(project), lines: cardLines(project), href: projectHref(project) };
}

/** @throws {never} */
export function projectsViewAt(address: URL): ProjectsView {
  return projectsViewOf(address.searchParams.get(projectsParameter) ?? "");
}

/** @throws {never} */
export function projectsViewAddress(address: URL, view: ProjectsView): URL {
  const next = new URL(address);
  const query = projectsViewQuery(view);
  if (query === "") next.searchParams.delete(projectsParameter);
  else next.searchParams.set(projectsParameter, query);
  return next;
}

/** @throws {never} */
function homeCard(project: ListedProject, index: number): HomeCard {
  const amount = shownAmount(homeCardLabel(homeEntry(project)), project.funding);
  const stablecoin = project.rewardAsset === undefined || project.rewardAsset.kind === "stablecoin";
  return { group: homeGroup(cardPolicy(project).reward, amount, stablecoin), amount, featured: project.listingTier === "featured", index };
}

/** @throws {never} */
export function homeProjectOrder<P extends ListedProject>(projects: ReadonlyArray<P>): P[] {
  return projects
    .map((project, index) => ({ project, card: homeCard(project, index) }))
    .sort((left, right) => (homeBefore(left.card, right.card) ? -1 : homeBefore(right.card, left.card) ? 1 : 0))
    .map(({ project }) => project);
}

/** @throws {never} */
export function homeSections<P extends ListedProject>(projects: ReadonlyArray<P>, view: ProjectsView): { readonly featured: P[]; readonly community: P[] } {
  const shown = homeProjectOrder(homeProjects(projects, view));
  return { featured: shown.filter((project) => project.listingTier === "featured"), community: shown.filter((project) => project.listingTier === "community") };
}
