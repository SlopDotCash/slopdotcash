// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/blog.md, "Story: Read the blog"; spec/fees/feeReport.md, "Story: Publish the burn ledger"; spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/points/seasons.md, "Story: Rank a season by accepted-work Points"; spec/slopbot/humanChecks.md, "Story: Ask for a hands-on check that only a person can do"; spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"; spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"
import { BlogPage } from "../screens/blog/BlogPage.tsx";
import { CardPage } from "../screens/cards/CardPage.tsx";
import { CardSetupPage } from "../screens/cards/CardSetupPage.tsx";
import { ChecksPage } from "../screens/checks/ChecksPage.tsx";
import { CardDepositPage } from "../screens/fee/CardDepositPage.tsx";
import { StandingDepositPage } from "../screens/fee/StandingDepositPage.tsx";
import { BurnLedger } from "../screens/public/BurnLedger.tsx";
import { EarningsBoardPage } from "../screens/public/EarningsBoardPage.tsx";
import { ProvingGroundPage } from "../screens/public/ProvingGroundPage.tsx";
import { ReceiptsPage } from "../screens/public/ReceiptsPage.tsx";
import { RecordTermsPage } from "../screens/public/RecordTermsPage.tsx";
import { RecruitingDirectoryPage } from "../screens/public/RecruitingDirectoryPage.tsx";
import { SeasonsPage } from "../screens/public/SeasonsPage.tsx";
import { SponsorProgrammePage } from "../screens/public/SponsorProgrammePage.tsx";
import { type ExtraRoute, type TermsPageName } from "./extraRouteHead.ts";
import { RecordRoute } from "./publicPages.tsx";
import { PrivateReportPage } from "../screens/security/program/PrivateReportPage.tsx";
import type { PageRuntime } from "./runtime.vibe";

export { extraRouteHead, extraRouteOf, type ExtraHead, type ExtraRoute } from "./extraRouteHead.ts";

function termsLive(name: TermsPageName, runtime: PageRuntime, burnLedgerCursor: string | undefined) {
  return name === "buyback" ? <BurnLedger runtime={runtime} cursor={burnLedgerCursor} /> : undefined;
}

export function ExtraRoutePage({ route, runtime, burnLedgerCursor }: { route: ExtraRoute; runtime: PageRuntime; burnLedgerCursor: string | undefined }) {
  switch (route.kind) {
    case "Deposit":
      return <StandingDepositPage runtime={runtime} />;
    case "Record":
      return <RecordRoute runtime={runtime} />;
    case "Receipts":
      return <ReceiptsPage runtime={runtime} />;
    case "EarningsBoard":
      return <EarningsBoardPage runtime={runtime} />;
    case "Seasons":
      return <SeasonsPage runtime={runtime} />;
    case "ProvingGround":
      return <ProvingGroundPage runtime={runtime} />;
    case "SponsorProgrammes":
      return <SponsorProgrammePage runtime={runtime} programmeId={route.programmeId} />;
    case "Recruiting":
      return <RecruitingDirectoryPage runtime={runtime} />;
    case "Checks":
      return <ChecksPage runtime={runtime} />;
    case "CardSetup":
      return <CardSetupPage runtime={runtime} />;
    case "Report":
      return <PrivateReportPage key={`${route.owner}/${route.repo}`} runtime={runtime} owner={route.owner} repo={route.repo} />;
    case "Card":
      return <CardPage key={`${route.owner}/${route.repo}/${route.number}`} runtime={runtime} address={route} />;
    case "CardDeposit":
      return <CardDepositPage key={`${route.owner}/${route.repo}/${route.number}`} address={{ owner: route.owner, repo: route.repo, number: route.number }} />;
    case "Terms":
      return <RecordTermsPage name={route.name} live={termsLive(route.name, runtime, burnLedgerCursor)} />;
    case "Blog":
      return <BlogPage runtime={runtime} target={route.target} />;
    default: {
      const _exhaustive: never = route;
      return _exhaustive;
    }
  }
}
