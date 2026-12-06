// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/points/seasons.md, "Story: Rank a season by accepted-work Points"
import { SITE_ORIGIN } from "../platform/site.ts";

export const termsPageNames = ["referrals", "buyback", "october-allocation", "sponsored-pools", "privacy", "secure-your-repo", "prize-pots", "sloperator"] as const;

export type TermsPageName = (typeof termsPageNames)[number];

export type ExtraRoute =
  | { readonly kind: "Deposit" }
  | { readonly kind: "Record" }
  | { readonly kind: "Receipts" }
  | { readonly kind: "EarningsBoard" }
  | { readonly kind: "Seasons" }
  | { readonly kind: "ProvingGround" }
  | { readonly kind: "SponsorProgrammes"; readonly programmeId?: string }
  | { readonly kind: "Recruiting" }
  | { readonly kind: "Terms"; readonly name: TermsPageName };

export interface ExtraHead {
  readonly title: string;
  readonly canonical: string | undefined;
}

const termsTitles: Readonly<Record<TermsPageName, string>> = {
  referrals: "Referral program",
  buyback: "SLOP buyback",
  "october-allocation": "October allocation",
  "sponsored-pools": "Sponsored pools",
  privacy: "Privacy policy",
  "secure-your-repo": "Private security reporting for your repo",
  "prize-pots": "Prize pots for open-source work",
  sloperator: "Sloperator for macOS",
};

const sponsorProgrammeIdPattern = /^[A-Za-z0-9_-]{1,80}$/u;

export function extraRouteOf(pathname: string): ExtraRoute | undefined {
  const normalized = pathname.replace(/\/+$/u, "") || "/";
  if (normalized.startsWith("/sponsor-programmes/")) {
    const id = normalized.slice("/sponsor-programmes/".length);
    if (sponsorProgrammeIdPattern.test(id)) return { kind: "SponsorProgrammes", programmeId: id };
    return undefined;
  }
  switch (normalized) {
    case "/deposit":
      return { kind: "Deposit" };
    case "/record":
      return { kind: "Record" };
    case "/receipts":
      return { kind: "Receipts" };
    case "/earnings-board":
      return { kind: "EarningsBoard" };
    case "/seasons":
      return { kind: "Seasons" };
    case "/proving-ground":
      return { kind: "ProvingGround" };
    case "/sponsor-programmes":
      return { kind: "SponsorProgrammes" };
    case "/recruiting":
      return { kind: "Recruiting" };
    case "/referrals":
      return { kind: "Terms", name: "referrals" };
    case "/buyback":
      return { kind: "Terms", name: "buyback" };
    case "/october-allocation":
      return { kind: "Terms", name: "october-allocation" };
    case "/sponsored-pools":
      return { kind: "Terms", name: "sponsored-pools" };
    case "/privacy":
      return { kind: "Terms", name: "privacy" };
    case "/secure-your-repo":
      return { kind: "Terms", name: "secure-your-repo" };
    case "/prize-pots":
      return { kind: "Terms", name: "prize-pots" };
    case "/sloperator":
      return { kind: "Terms", name: "sloperator" };
    default:
      return undefined;
  }
}

export function extraRouteHead(route: ExtraRoute): ExtraHead {
  switch (route.kind) {
    case "Deposit":
      return { title: "Standing deposit · Slop", canonical: undefined };
    case "Record":
      return { title: "Public record · Slop", canonical: `${SITE_ORIGIN}/record` };
    case "Receipts":
      return { title: "Receipts · Slop", canonical: `${SITE_ORIGIN}/receipts` };
    case "EarningsBoard":
      return { title: "Earnings board · Slop", canonical: `${SITE_ORIGIN}/earnings-board` };
    case "Seasons":
      return { title: "Seasons · Slop", canonical: `${SITE_ORIGIN}/seasons` };
    case "ProvingGround":
      return { title: "Proving ground · Slop", canonical: `${SITE_ORIGIN}/proving-ground` };
    case "SponsorProgrammes":
      return route.programmeId === undefined
        ? { title: "Sponsor programmes · Slop", canonical: `${SITE_ORIGIN}/sponsor-programmes` }
        : { title: "Sponsor programme · Slop", canonical: `${SITE_ORIGIN}/sponsor-programmes/${encodeURIComponent(route.programmeId)}` };
    case "Recruiting":
      return { title: "Recruiting directory · Slop", canonical: `${SITE_ORIGIN}/recruiting` };
    case "Terms":
      return { title: `${termsTitles[route.name]} · Slop`, canonical: `${SITE_ORIGIN}/${route.name}` };
    default: {
      const _exhaustive: never = route;
      return _exhaustive;
    }
  }
}
