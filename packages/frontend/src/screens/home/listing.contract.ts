// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/poolListing.md, "A monthly pool is listed only in a month its vaults fund, and a funding read that cannot be used lists it on its amount"; spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"; spec/frontend/poolListing.md, "Home opens on the Funded projects, and its All projects view adds each project left out only for its funding, labelled unfunded with no amount"; spec/frontend/poolListing.md, "Each home section orders stablecoin pools by shown monthly amount, then token pools, external prizes and points only, and breaks ties by Featured then registry order"; spec/frontend/projections.md, "Listings tag a positive current amount as Vaulted, Promised or Configured, and say when it is not vaulted"; spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"
import { vectors } from "../../kernels/vectors.ts";
import type { SecurityProgramStatus } from "../../kernels/rewardSummary.ts";
import { bounty, community, configured, funded, held, pointsOnly, pool, prize, promised, reviewed, tokenPool, unread, unreadable, unverified, withdrawn } from "./fixtures.ts";
import { type CardReward, cardLines, cardReward, compactPrizeLabel, homeCardView, type HomeCardView, homeDescription, homeProjectOrder, homeProjects, homeSections, projectsViewAddress, projectsViewAt, listedThisMonth, type ListedProject, onSponsors, openOffers, sponsorPoolLine } from "./listing.ts";

const separateBounty = (status: SecurityProgramStatus): ListedProject => ({
  ...community[0],
  id: `bounty-${status}`,
  slug: `bounty-${status}`,
  securityBounty: { rewardMode: "separate", status, eligibility: "in-scope-security", amount: { grossMinor: 50_000_000_000n, decimals: 6 }, funding: { state: "verified" } },
});

const offerBounty = { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { grossMinor: 50_000_000_000n, decimals: 6 }, funding: { state: "verified" } } as const;

const offerProject = (closesAt: string | null): ListedProject => ({ ...separateBounty("open"), securityBounty: Object.assign({}, offerBounty, { closesAt }) });

const named = (project: ListedProject, id: string, patch: Partial<ListedProject> = {}): ListedProject => ({ ...project, ...patch, id, slug: id });

const ids = (projects: ReadonlyArray<ListedProject>) => projects.map((project) => project.id);

const fundedSeparateBounty = named(separateBounty("open"), "funded-separate-bounty", { funding: funded(5_000_000_000n), reward: pool.reward });

const cycleCapSeparateBounty = named(separateBounty("open"), "cycle-cap-separate-bounty", {
  funding: funded(250_000_000n),
  reward: { ...pool.reward, monthlyCapMinor: 0n, monthlyCapDisplay: "0 USDC", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: 250_000_000n }] },
});

const eighteenDecimalStablecoin: ListedProject = {
  ...pool,
  id: "eighteen-decimal-stablecoin",
  slug: "eighteen-decimal-stablecoin",
  funding: funded(250_000_000_000_000_000_000n),
  reward: { ...pool.reward, monthlyCapMinor: 0n, monthlyCapDisplay: "0 USDC" },
  rewardAsset: { kind: "stablecoin", network: "base", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 18 },
};

export const cardsTagAPositiveMonthAndNameAnOpenOfferAPrizeOrPointsOnly = vectors<ListedProject, CardReward>([
  [pool, { amount: "$5k", unit: "/mo", tag: "Vaulted" }],
  [eighteenDecimalStablecoin, { amount: "$250", unit: "/mo", tag: "Vaulted" }],
  [promised, { amount: "250 USDC", unit: "/mo", tag: "Promised", warning: "Not vaulted" }],
  [unverified, { amount: "250 USDC", unit: "/mo", tag: "Promised", warning: "Vault funding unverified" }],
  [configured, { amount: "250 USDC", unit: "/mo", tag: "Configured", warning: "Not vaulted" }],
  [{ ...pool, funding: withdrawn(5_000_000_000n) }, { amount: "5,000 USDC", unit: "/mo", tag: "Configured", warning: "Not vaulted" }],
  [{ ...pool, funding: pointsOnly }, { amount: "Points only" }],
  [bounty, { amount: "$50k", unit: "/ Critical" }],
  [separateBounty("open"), { amount: "$50k", unit: "/ Finding" }],
  [separateBounty("closed"), { amount: "Points only" }],
  [prize, { amount: "Points", unit: "+ external prize" }],
], cardReward);

export const cardLinesShowACommittedReviewBudgetAndTheShareBesideAShownMonth = vectors<ListedProject, ReadonlyArray<string>>([
  [pool, ["Maintainer share 10%"]],
  [{ ...pool, funding: pointsOnly }, []],
  [reviewed, ["+$300 reviews", "Maintainer share 10%"]],
  [{ ...reviewed, funding: pointsOnly, reward: { ...reviewed.reward, reviewBudget: { ...reviewed.reward.reviewBudget!, fundingState: "pledged" } } }, []],
], cardLines);

export const aMonthlyPoolIsListedOnlyInAMonthItsVaultsFund = vectors<ListedProject, boolean>([
  [pool, true],
  [tokenPool, true],
  [{ ...pool, funding: withdrawn(250_000_000n) }, false],
  [configured, false],
  [promised, false],
  [unverified, false],
  [{ ...pool, funding: unread(250_000_000n) }, true],
  [unreadable(configured, "PoolFailed"), true],
  [unreadable(promised, "PoolStale"), true],
  [unreadable(configured, "PoolLoading"), true],
  [{ ...separateBounty("open"), funding: promised.funding }, true],
  [{ ...pool, funding: pointsOnly }, false],
  [{ ...pool, funding: { ...pointsOnly, read: "PoolFailed" } }, false],
  [{ ...pool, status: "paused", funding: pointsOnly }, false],
  [separateBounty("open"), true],
  [separateBounty("draft"), false],
  [prize, true],
], listedThisMonth);

export const sponsorsListAnyStatusButLeaveAHeldProjectOut = vectors<ListedProject, boolean>([
  [pool, true],
  [{ ...pool, status: "paused" }, true],
  [held, false],
  [{ ...pool, funding: pointsOnly }, false],
  [configured, false],
  [promised, false],
  [unreadable(configured, "PoolFailed"), true],
], onSponsors);

export const sponsorsWriteTheMonthWithItsTagOrInTheVault = vectors<ListedProject, string>([
  [pool, "5,000 USDC monthly · in the vault"],
  [promised, "250 USDC monthly · Promised · Not vaulted"],
  [configured, "250 USDC monthly · Configured · Not vaulted"],
  [unverified, "250 USDC monthly · Promised · Vault funding unverified"],
  [bounty, "Security bounty"],
], sponsorPoolLine);

const homeCandidates = [
  pool,
  bounty,
  prize,
  community[0],
  named(pool, "paused", { status: "paused" }),
  named(pool, "retired", { listingTier: "retired" }),
  held,
  named(pool, "loading", { funding: { ...funded(5_000_000_000n), read: "PoolLoading" } }),
  named(pool, "failed-read", { funding: unread(5_000_000_000n) }),
  named(configured, "unvaulted"),
  named(promised, "promised-only"),
  named(pool, "withdrawn", { funding: withdrawn(5_000_000_000n) }),
  named(tokenPool, "vaulted-token"),
];

export const homeListsSettledListedPlacedProjectsWithoutBountyCards = vectors<ReadonlyArray<ListedProject>, string[]>([
  [homeCandidates, ["slopdotcash", "prize-lab", "failed-read", "vaulted-token"]],
], (projects) => ids(homeProjects(projects, "FundedProjects")));

export const homeKeepsAFundedPoolWithASeparateBounty = vectors<ReadonlyArray<ListedProject>, string[]>([
  [[fundedSeparateBounty], ["funded-separate-bounty"]],
], (projects) => ids(homeProjects(projects, "FundedProjects")));

export const homeKeepsAFundedCycleCapPoolWithASeparateBounty = vectors<ReadonlyArray<ListedProject>, string[]>([
  [[cycleCapSeparateBounty], ["cycle-cap-separate-bounty"]],
], (projects) => ids(homeProjects(projects, "FundedProjects")));

const larger = named(pool, "larger", { listingTier: "community", funding: funded(9_000_000_000n), reward: { ...pool.reward, monthlyCapMinor: 9_000_000_000n } });

export const homeOrdersByListedAmountThenGroupThenFeaturedThenRegistry = vectors<ReadonlyArray<ListedProject>, string[]>([
  [[unreadable(configured, "PoolFailed"), prize, tokenPool, pool, larger], ["larger", "slopdotcash", "configured-pool", "token-pool", "prize-lab"]],
  [[named(pool, "community-same", { listingTier: "community" }), pool], ["slopdotcash", "community-same"]],
], (projects) => ids(homeProjectOrder(projects)));

export const homeSplitsTheOneOrderIntoFeaturedCardsAndCommunityRows = vectors<ReadonlyArray<ListedProject>, [string[], string[]]>([
  [[{ ...configured, funding: funded(250_000_000n) }, bounty, tokenPool, prize, pool, larger], [["slopdotcash", "prize-lab"], ["larger", "configured-pool", "token-pool"]]],
  [[bounty, held], [[], []]],
], (projects) => {
  const { featured, community: rows } = homeSections(projects, "FundedProjects");
  return [ids(featured), ids(rows)];
});

export const allProjectsAddsTheProjectsLeftOutOnlyForTheirFunding = vectors<ReadonlyArray<ListedProject>, [string[], string[]]>([
  [homeCandidates, [["slopdotcash", "prize-lab", "failed-read", "vaulted-token"], ["slopdotcash", "prize-lab", "community-1", "failed-read", "unvaulted", "promised-only", "withdrawn", "vaulted-token"]]],
  [[bounty, held], [[], []]],
], (projects) => [ids(homeProjects(projects, "FundedProjects")), ids(homeProjects(projects, "AllProjects"))]);

export const allProjectsSortsAnUnfundedPoolAfterEveryPoolWithAnAmount = vectors<ReadonlyArray<ListedProject>, [string[], string[]]>([
  [[configured, prize, tokenPool, pool, larger], [["slopdotcash", "prize-lab"], ["larger", "token-pool", "configured-pool"]]],
], (projects) => {
  const { featured, community: rows } = homeSections(projects, "AllProjects");
  return [ids(featured), ids(rows)];
});

const unfunded = { amount: "No pool this month", tag: "Unfunded" } as const;

export const anUnfundedCardShowsNoAmountAndOpensTheFundingView = vectors<ListedProject, HomeCardView>([
  [pool, { reward: { amount: "$5k", unit: "/mo", tag: "Vaulted" }, lines: ["Maintainer share 10%"], href: "/projects/slopdotcash" }],
  [configured, { reward: unfunded, lines: ["Fund this project"], href: "/projects/configured-pool#funding" }],
  [promised, { reward: unfunded, lines: ["Fund this project"], href: "/projects/promised-pool#funding" }],
  [reviewed, { reward: { amount: "$5k", unit: "/mo", tag: "Vaulted" }, lines: ["+$300 reviews", "Maintainer share 10%"], href: "/projects/reviewed-pool" }],
  [{ ...reviewed, funding: withdrawn(5_000_000_000n) }, { reward: unfunded, lines: ["+$300 reviews", "Fund this project"], href: "/projects/reviewed-pool#funding" }],
  [prize, { reward: { amount: "Points", unit: "+ external prize" }, lines: [], href: "/projects/prize-lab" }],
], homeCardView);

export const aCardOffersFundingOnlyWhenUnfundedWithAVault = vectors<ListedProject, HomeCardView>([
  [{ ...reviewed, escrow: undefined, funding: withdrawn(5_000_000_000n) }, { reward: unfunded, lines: ["+$300 reviews"], href: "/projects/reviewed-pool" }],
  [community[0], { reward: unfunded, lines: [], href: "/projects/community-1" }],
  [{ ...community[0], escrow: { deployments: [] } }, { reward: unfunded, lines: [], href: "/projects/community-1" }],
  [unreadable(promised, "PoolFailed"), { reward: { amount: "250 USDC", unit: "/mo", tag: "Promised", warning: "Not vaulted" }, lines: ["Maintainer share 10%"], href: "/projects/promised-pool" }],
  [unreadable(configured, "PoolFailed"), { reward: { amount: "250 USDC", unit: "/mo", tag: "Configured", warning: "Not vaulted" }, lines: ["Maintainer share 10%"], href: "/projects/configured-pool" }],
  [unreadable(unverified, "PoolFailed"), { reward: { amount: "250 USDC", unit: "/mo", tag: "Promised", warning: "Vault funding unverified" }, lines: ["Maintainer share 10%"], href: "/projects/unverified-pool" }],
], homeCardView);

export const theProjectsViewRoundTripsThroughTheAddress = vectors<string, [string, string, string]>([
  ["https://slop.cash/", ["FundedProjects", "https://slop.cash/?projects=all", "https://slop.cash/"]],
  ["https://slop.cash/?projects=all", ["AllProjects", "https://slop.cash/?projects=all", "https://slop.cash/"]],
  ["https://slop.cash/?audience=maintainer&projects=funded#projects", ["FundedProjects", "https://slop.cash/?audience=maintainer&projects=all#projects", "https://slop.cash/?audience=maintainer#projects"]],
], (href) => {
  const address = new URL(href);
  return [projectsViewAt(address), projectsViewAddress(address, "AllProjects").toString(), projectsViewAddress(address, "FundedProjects").toString()];
});

export const prizeLabelsCompactOnlyWellFormedAmounts = vectors<string, string>([
  ["$25,000 prize", "$25k prize"],
  ["$1000 prize", "$1k prize"],
  ["$,, prize", "$,, prize"],
  ["$1,00 prize", "$1,00 prize"],
  ["$1,000.50 prize", "$1,000.50 prize"],
], compactPrizeLabel);

export const homeCutsADescriptionAtFiveHundredCodePoints = vectors<string, string>([
  ["Short.", "Short."],
  ["a".repeat(500), "a".repeat(500)],
  ["a".repeat(501), `${"a".repeat(500)}...`],
  [`${"a".repeat(499)} b`, `${"a".repeat(499)}...`],
  ["\u{1F600}".repeat(501), `${"\u{1F600}".repeat(500)}...`],
], homeDescription);

// spec/security/program.md, "Receipt terms come only from the open published revision"
export const openOffersLeaveAnExpiredProgramOut = vectors<ReadonlyArray<ListedProject>, string[]>([
  [[offerProject("2999-01-01T00:00:00.000Z")], ["bounty-open"]],
  [[offerProject(null)], ["bounty-open"]],
  [[offerProject("2000-01-01T00:00:00.000Z")], []],
], (projects) => ids(openOffers(projects)));

// spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"; spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"
export const openOffersLeaveAHeldOrOutOfRotationProjectOut = vectors<ReadonlyArray<ListedProject>, string[]>([
  [[offerProject(null)], ["bounty-open"]],
  [[named(offerProject(null), "held-offer", { held: true })], []],
  [[named(offerProject(null), "rotation-offer", { outOfRotation: true })], []],
  [[named(offerProject(null), "held-offer", { held: true }), offerProject(null)], ["bounty-open"]],
], (projects) => ids(openOffers(projects)));
