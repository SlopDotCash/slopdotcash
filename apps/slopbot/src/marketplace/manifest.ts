// spec/slopbot/marketplace.md, "Paid organization plans require 100 active Marketplace installs and free plans cover public repositories only"
import { paidPlanInstallThreshold, paidPlansOfferable, planPermitted } from "../../gen/slopbot__marketplace.ts";
import type { AccountKind } from "../../gen/slopbot__marketplace.ts";
import type { MarketplacePlan } from "../../gen/slopbot__repositoryScope.ts";

export interface MarketplacePlanListing {
  readonly slug: string;
  readonly name: string;
  readonly tier: Exclude<MarketplacePlan, "NoPlan">;
  readonly monthlyPriceInCents: number;
  readonly allowedAccounts: ReadonlyArray<"User" | "Organization">;
  readonly coversPrivateRepositories: boolean;
  readonly minActiveInstalls: number;
  readonly poolParticipation: false;
  readonly pointsPayout: false;
}

export interface GitHubAppManifest {
  readonly name: string;
  readonly url: string;
  readonly hook_attributes: {
    readonly url: string;
    readonly active: true;
  };
  readonly public: true;
  readonly default_permissions: {
    readonly contents: "read";
    readonly issues: "write";
    readonly metadata: "read";
    readonly pull_requests: "write";
  };
  readonly default_events: ReadonlyArray<string>;
}

export const marketplacePlans: ReadonlyArray<MarketplacePlanListing> = [
  {
    slug: "free",
    name: "Free",
    tier: "FreePlan",
    monthlyPriceInCents: 0,
    allowedAccounts: ["User", "Organization"],
    coversPrivateRepositories: false,
    minActiveInstalls: 0,
    poolParticipation: false,
    pointsPayout: false,
  },
  {
    slug: "organization-gate",
    name: "Organization Gate",
    tier: "PaidOrgPlan",
    monthlyPriceInCents: 4900,
    allowedAccounts: ["Organization"],
    coversPrivateRepositories: true,
    minActiveInstalls: paidPlanInstallThreshold,
    poolParticipation: false,
    pointsPayout: false,
  },
] as const;

/** @throws {never} */
export function appManifestFor(webhookUrl: string, homepageUrl: string): GitHubAppManifest {
  return {
    name: "Slopbot",
    url: homepageUrl,
    hook_attributes: {
      url: webhookUrl,
      active: true,
    },
    public: true,
    default_permissions: {
      contents: "read",
      issues: "write",
      metadata: "read",
      pull_requests: "write",
    },
    default_events: [
      "installation",
      "issue_comment",
      "issues",
      "marketplace_purchase",
      "pull_request",
      "pull_request_review",
      "pull_request_review_comment",
    ],
  };
}

/** @throws {never} */
export function accountKindOf(accountType: string): AccountKind {
  return accountType === "Organization" ? "OrgAccount" : "UserAccount";
}

/** @throws {never} */
export function planTierFromPrice(monthlyPriceInCents: number, yearlyPriceInCents: number, accountType: string): MarketplacePlan {
  if (!Number.isSafeInteger(monthlyPriceInCents) || !Number.isSafeInteger(yearlyPriceInCents)) return "NoPlan";
  if (monthlyPriceInCents < 0 || yearlyPriceInCents < 0) return "NoPlan";
  if (monthlyPriceInCents === 0 && yearlyPriceInCents === 0) return "FreePlan";
  return accountType === "Organization" ? "PaidOrgPlan" : "NoPlan";
}

/** @throws {never} */
export function offeredPlansFor(accountType: "User" | "Organization", activeInstalls: number): ReadonlyArray<MarketplacePlanListing> {
  const kind = accountKindOf(accountType);
  if (!Number.isSafeInteger(activeInstalls) || activeInstalls < 0) return marketplacePlans.filter((plan) => plan.tier === "FreePlan");
  return marketplacePlans.filter((plan) => planPermitted(plan.tier, kind, activeInstalls));
}

/** @throws {never} */
export function paidTierUnlocked(activeInstalls: number): boolean {
  return Number.isSafeInteger(activeInstalls) && activeInstalls >= 0 && paidPlansOfferable(activeInstalls);
}
