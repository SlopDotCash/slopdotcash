// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { PageHeader } from "@repo/ui";
import type { ReactNode } from "react";
import { type TermsPageName } from "../../app/extraRouteHead.ts";
import { PageShell } from "../../app/PageShell.tsx";
import { depositsEverOpen, depositsOpen } from "../../wallets/fee/cardTerms.ts";
import { buyback } from "./terms/buyback.tsx";
import { learn } from "./terms/learn.tsx";
import { octoberAllocation } from "./terms/october-allocation.tsx";
import { privacy } from "./terms/privacy.tsx";
import { referrals } from "./terms/referrals.tsx";
import { secureYourRepo } from "./terms/secure-your-repo.tsx";
import { slopbotDepositTerms } from "./terms/slopbot-deposit-terms.tsx";
import { slopbotMaintainerTerms } from "./terms/slopbot-maintainer-terms.tsx";
import { slopbotTerms } from "./terms/slopbot-terms.tsx";
import { slopbot } from "./terms/slopbot.tsx";
import { sponsoredPools } from "./terms/sponsored-pools.tsx";
import type { TermsPage } from "./terms/terms.ts";

const termsPages: Readonly<Record<TermsPageName, (deposits: boolean) => TermsPage>> = {
  referrals: () => referrals,
  buyback: () => buyback,
  "october-allocation": () => octoberAllocation,
  "sponsored-pools": () => sponsoredPools,
  privacy,
  "secure-your-repo": () => secureYourRepo,
  learn: () => learn,
  slopbot,
  "slopbot/terms": () => slopbotTerms,
  "slopbot/maintainer-terms": slopbotMaintainerTerms,
  "slopbot/deposit-terms": slopbotDepositTerms,
};

export function RecordTermsPage({ name, live, deposits = name === "slopbot" || name === "slopbot/deposit-terms" ? depositsOpen : depositsEverOpen }: { name: TermsPageName; live?: ReactNode; deposits?: boolean }) {
  const page = termsPages[name](deposits);
  return (
    <PageShell width="md" gap="6">
      <PageHeader title={page.title} />
      <p className="text-xs text-muted-foreground">{page.stamp}</p>
      {page.status ? <div className="rounded-lg border border-border bg-card p-4 text-sm leading-prose text-foreground">{page.status}</div> : null}
      {live}
      <article className="flex flex-col gap-4 text-sm leading-prose text-foreground [&_a:not(.inline-flex)]:text-primary [&_a:not(.inline-flex)]:underline [&_a:not(.inline-flex)]:underline-offset-4 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_p]:text-muted-foreground [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {page.body}
      </article>
      <p className="border-t border-border pt-4 text-sm text-muted-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4">
        {page.links}
      </p>
    </PageShell>
  );
}
