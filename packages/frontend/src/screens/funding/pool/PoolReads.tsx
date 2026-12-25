// spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"
import { Alert, Button, Skeleton, Status } from "@repo/ui";
import type { ReactNode } from "react";
import { useOnce } from "../../../app/hooks.ts";
import type { PageRuntime } from "../../../app/runtime.vibe";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
import { projectReads, projectRuntime, type ShownRead } from "../../projects/reads.vibe";
import { FundPoolFrame } from "./FundPoolView.tsx";
import type { PoolReading } from "./usePoolReading.ts";

export function WithPoolReads({ runtime, name, projectHref, children }: { runtime: PageRuntime; name: string; projectHref: string; children: (pool: ShownRead<PoolFundingIndex>) => ReactNode }) {
  const reads = useOnce(projectRuntime(runtime), "reads", () => projectReads());
  if (reads.status === "done") return children(reads.value.pool);
  return (
    <FundPoolFrame name={name} projectHref={projectHref}>
      {reads.status === "failed" ? <Alert variant="destructive">{reads.message}</Alert> : <Skeleton shape="form" count={3} label="Reading the pool" />}
    </FundPoolFrame>
  );
}

const readingText = {
  ReadingAgain: "The vault's balance is being read, so nothing is asked for yet. This can take a few minutes.",
  ReadingNewVault: "Reading the new vault's balance. This can take a few minutes.",
  Unread: "The vault's balance could not be read, so nothing is asked for yet.",
} as const;

export function ReadingState({ reading, arrived, onRetry }: Pick<PoolReading, "reading" | "arrived"> & { onRetry: () => void }) {
  if (reading === "Read") return null;
  if (reading === "Reading") return <Skeleton shape="form" count={3} label="Reading the vault's balance" />;
  const again = (
    <Button variant="outline" size="sm" onClick={onRetry}>
      {reading === "Unread" ? "Retry" : "Check again"}
    </Button>
  );
  return (
    <Alert variant={reading === "Unread" ? "destructive" : "info"} action={again}>
      {reading === "DepositArriving" ? arrived : readingText[reading]}
    </Alert>
  );
}

export function PoolNotices({ recorded = "", turned, settled, onRetry }: { recorded?: string; turned: boolean; settled: boolean; onRetry: () => void }) {
  return (
    <>
      {recorded ? <Alert variant="info">{recorded}</Alert> : null}
      {turned ? <Alert variant="info">A new month has started, so the amounts were updated.</Alert> : null}
      {settled ? (
        <div className="flex flex-wrap items-center gap-3">
          <Status presentation={{ tone: "Notice", icon: "Clock", label: "Your deposit is in. The amounts here update once the vault's balance is read again." }} />
          <Button variant="outline" size="sm" onClick={onRetry}>
            Check again
          </Button>
        </div>
      ) : null}
    </>
  );
}
