// spec/app/index.md, "Story: Open a page by its address"; spec/fees/feeReport.md, "Story: Publish the burn ledger"; spec/frontend/recordPages.md, "Story: See what members earned each month"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { StandingDepositPage } from "../screens/fee/StandingDepositPage.tsx";
import { BurnLedger } from "../screens/public/BurnLedger.tsx";
import { EarningsBoardPage } from "../screens/public/EarningsBoardPage.tsx";
import { ReceiptsPage } from "../screens/public/ReceiptsPage.tsx";
import { RecordTermsPage } from "../screens/public/RecordTermsPage.tsx";
import { type ExtraRoute } from "./extraRouteHead.ts";
import { RecordRoute } from "./publicPages.tsx";
import type { PageRuntime } from "./runtime.vibe";

export { extraRouteHead, extraRouteOf, type ExtraHead, type ExtraRoute } from "./extraRouteHead.ts";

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
    case "Terms":
      return <RecordTermsPage name={route.name} live={route.name === "buyback" ? <BurnLedger runtime={runtime} cursor={burnLedgerCursor} /> : undefined} />;
    default: {
      const _exhaustive: never = route;
      return _exhaustive;
    }
  }
}
