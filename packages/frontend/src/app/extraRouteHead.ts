// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/points/seasons.md, "Story: Rank a season by accepted-work Points"; spec/slopbot/humanChecks.md, "Story: Ask for a hands-on check that only a person can do"; spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"; spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"
import { SITE_ORIGIN } from "../platform/site.ts";
import { type BlogTarget, blogTargetOf } from "../screens/blog/target.ts";

export const termsPageNames = ["referrals", "buyback", "october-allocation", "sponsored-pools", "privacy", "secure-your-repo", "learn", "slopbot", "slopbot/terms", "slopbot/maintainer-terms", "slopbot/deposit-terms"] as const;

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
  | { readonly kind: "Checks" }
  | { readonly kind: "CardSetup" }
  | { readonly kind: "Report"; readonly owner: string; readonly repo: string }
  | { readonly kind: "Card"; readonly owner: string; readonly repo: string; readonly number: string }
  | { readonly kind: "CardDeposit"; readonly owner: string; readonly repo: string; readonly number: string }
  | { readonly kind: "Terms"; readonly name: TermsPageName }
  | { readonly kind: "Blog"; readonly target: BlogTarget };

export interface ExtraHead {
  readonly title: string;
  readonly canonical: string | undefined;
  readonly description?: string;
  readonly image?: { readonly url: string; readonly alt: string };
  readonly feed?: string;
  readonly titledByPage?: boolean;
}

const termsTitles: Readonly<Record<TermsPageName, string>> = {
  referrals: "Referral program",
  buyback: "SLOP buyback",
  "october-allocation": "October allocation",
  "sponsored-pools": "Sponsored pools",
  privacy: "Privacy policy",
  "secure-your-repo": "Private security reporting for your repo",
  learn: "Learn to code on real projects",
  slopbot: "Get help on your project, and get paid for it",
  "slopbot/terms": "Card terms for Slopbot",
  "slopbot/maintainer-terms": "Maintainer terms for Slopbot",
  "slopbot/deposit-terms": "Deposit terms for Slopbot",
};

export const pageDescriptions: Readonly<Record<string, string>> = {
  "/how-it-works": "How Slop splits a project's monthly pool by merged work, what it costs, and how contributors and maintainers get started.",
  "/prizes": "Put up a prize for work on open-source repos. Slop splits it by the work maintainers merged, or pays the winners you name.",
  "/points": "Everyone with merged work on the open-source projects listed on Slop.",
  "/projects/new": "List your open-source repo on Slop for free. Add private security reports, pull request review and, if you want, a paid pool.",
  "/requested": "Open-source repos that Slop contributors with merged work have asked to work on.",
  "/record": "Slop's public record: merged work, contributors, projects and payments.",
  "/receipts": "Every monthly pool that paid outside contributors through Slop, with its payment record.",
  "/secure-your-repo": "A free private inbox for security reports on your open-source repo. Every report needs proof you can run, and spam is closed for you.",
  "/learn": "Learn to code with your own coding agent by making a first change to a real open-source project.",
  "/referrals": "Get $10 for each repo that adds Slopbot through your link, or refer an open-source project. The terms that apply.",
};

const slopbotPreview = {
  description: "New contributors put $5 behind their pull request. Merge it and they pay nothing. Reject it and your project gets 75% after card fees. Free for maintainers.",
  image: { url: `${SITE_ORIGIN}/og-slop-cash-slopbot.png`, alt: "Get help on your project, and get paid for it." },
} as const;

const cardAddressPattern = /^\/slopbot\/(card|deposit)\/([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})\/([1-9][0-9]{0,8})$/u;
const reportAddressPattern = /^\/report\/([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})$/u;
const sponsorProgrammeIdPattern = /^[A-Za-z0-9_-]{1,80}$/u;

export function extraRouteOf(pathname: string): ExtraRoute | undefined {
  const normalized = pathname.replace(/\/+$/u, "") || "/";
  const blog = blogTargetOf(normalized.split("/").filter((segment) => segment !== ""));
  if (blog !== undefined) return { kind: "Blog", target: blog };
  if (normalized.startsWith("/sponsor-programmes/")) {
    const id = normalized.slice("/sponsor-programmes/".length);
    if (sponsorProgrammeIdPattern.test(id)) return { kind: "SponsorProgrammes", programmeId: id };
    return undefined;
  }
  const [, page, owner, repo, number] = cardAddressPattern.exec(normalized) ?? [];
  if (owner !== undefined && repo !== undefined && number !== undefined) return { kind: page === "deposit" ? "CardDeposit" : "Card", owner, repo, number };
  const [, reportOwner, reportRepo] = reportAddressPattern.exec(normalized) ?? [];
  if (reportOwner !== undefined && reportRepo !== undefined) return { kind: "Report", owner: reportOwner, repo: reportRepo };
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
    case "/checks":
      return { kind: "Checks" };
    case "/slopbot/setup":
      return { kind: "CardSetup" };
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
    case "/learn":
      return { kind: "Terms", name: "learn" };
    case "/slopbot":
      return { kind: "Terms", name: "slopbot" };
    case "/slopbot/terms":
      return { kind: "Terms", name: "slopbot/terms" };
    case "/slopbot/maintainer-terms":
      return { kind: "Terms", name: "slopbot/maintainer-terms" };
    case "/slopbot/deposit-terms":
      return { kind: "Terms", name: "slopbot/deposit-terms" };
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
    case "Checks":
      return { title: "Human checks · Slop", canonical: undefined };
    case "CardSetup":
      return { title: "Set up cards for new contributors · Slop", canonical: undefined };
    case "Report":
      return { title: "Report a security problem · Slop", canonical: undefined };
    case "Card":
      return { title: "Save a card for your pull request · Slop", canonical: undefined };
    case "CardDeposit":
      return { title: "Pay a deposit for your pull request · Slop", canonical: undefined };
    case "Terms":
      return { title: `${termsTitles[route.name]} · Slop`, canonical: `${SITE_ORIGIN}/${route.name}`, ...(route.name === "slopbot" ? slopbotPreview : {}) };
    case "Blog":
      return blogHead(route.target);
    default: {
      const _exhaustive: never = route;
      return _exhaustive;
    }
  }
}

function blogHead(target: BlogTarget): ExtraHead {
  switch (target.view) {
    case "BlogIndex":
      return { title: "Blog · Slop", canonical: `${SITE_ORIGIN}/blog`, description: "Guides, explainers and news from Slop.", feed: `${SITE_ORIGIN}/blog/feed.xml` };
    case "BlogPost":
      return { title: "Blog · Slop", canonical: `${SITE_ORIGIN}/blog/${encodeURIComponent(target.slug)}`, titledByPage: true };
    case "BlogManage":
      return { title: "Manage blog · Slop", canonical: undefined };
    case "BlogEditor":
      return { title: "Edit post · Slop", canonical: undefined };
    default: {
      const _exhaustive: never = target;
      return _exhaustive;
    }
  }
}
