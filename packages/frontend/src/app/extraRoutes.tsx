// spec/app/index.md, "Story: Open a page by its address"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { StandingDepositPage } from "../screens/fee/StandingDepositPage.tsx";
import { ReceiptsPage } from "../screens/public/ReceiptsPage.tsx";
import { RecordPage } from "../screens/public/RecordPage.tsx";
import { RecordTermsPage } from "../screens/public/RecordTermsPage.tsx";
import { type ExtraRoute } from "./extraRouteHead.ts";
import type { PageRuntime } from "./runtime.vibe";

export { extraRouteHead, extraRouteOf, type ExtraHead, type ExtraRoute, type TermsPageName } from "./extraRouteHead.ts";

export function ExtraRoutePage({ route, runtime }: { route: ExtraRoute; runtime: PageRuntime }) {
  switch (route.kind) {
    case "Deposit":
      return <StandingDepositPage runtime={runtime} />;
    case "Record":
      return <RecordPage runtime={runtime} />;
    case "Receipts":
      return <ReceiptsPage runtime={runtime} />;
    case "Terms":
      return <RecordTermsPage name={route.name} />;
    default: {
      const _exhaustive: never = route;
      return _exhaustive;
    }
  }
}
