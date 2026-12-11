// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { SITE_ORIGIN } from "../platform/site.ts";
import { type BlogTarget, blogTargetOf } from "../screens/blog/target.ts";
import type { TermsPageName } from "../screens/public/RecordTermsPage.tsx";

export type ExtraRoute =
  | { readonly kind: "Deposit" }
  | { readonly kind: "Record" }
  | { readonly kind: "Receipts" }
  | { readonly kind: "Terms"; readonly name: TermsPageName }
  | { readonly kind: "Blog"; readonly target: BlogTarget };

export interface ExtraHead {
  readonly title: string;
  readonly canonical: string | undefined;
  readonly description?: string;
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
  sloperator: "Sloperator for macOS",
};

export function extraRouteOf(pathname: string): ExtraRoute | undefined {
  const normalized = pathname.replace(/\/+$/u, "") || "/";
  const blog = blogTargetOf(normalized.split("/").filter((segment) => segment !== ""));
  if (blog !== undefined) return { kind: "Blog", target: blog };
  switch (normalized) {
    case "/deposit":
      return { kind: "Deposit" };
    case "/record":
      return { kind: "Record" };
    case "/receipts":
      return { kind: "Receipts" };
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
    case "Terms":
      return { title: `${termsTitles[route.name]} · Slop`, canonical: `${SITE_ORIGIN}/${route.name}` };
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
