// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"; spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"
import { type ReactNode, useState } from "react";
import { takesSponsorMoney } from "../../../../gen/frontend__fundPool.ts";
import type { PageRuntime } from "../../../app/runtime.vibe";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
import type { ShownProject } from "../../projects/project.schema.ts";
import type { ShownRead } from "../../projects/reads.vibe";
import { transactionUrl } from "../../../kernels/explorers.ts";
import type { ProjectMoved } from "../vault/funding.vibe";
import type { FundingDeployment, FundingProject } from "../vault/project.schema.ts";
import { PublicVaultFunding } from "../vault/PublicVaultFunding.tsx";
import { PoolNotices, ReadingState, WithPoolReads } from "./PoolReads.tsx";
import type { LinkMonths } from "./sponsorLink.ts";
import { sponsorTold } from "./sponsorTold.ts";
import { SponsorView } from "./SponsorView.tsx";
import { finalDepositOf } from "./settledDeposit.ts";
import { usePoolDeposit } from "./usePoolDeposit.ts";

export type SponsorPoolProps = {
  runtime: PageRuntime;
  name: string;
  project: FundingProject;
  listed: ShownProject;
  deployment: FundingDeployment;
  account: number;
  linked: LinkMonths;
  closed?: ReactNode;
  moved?: ReactNode;
  onProjectMoved: (moved: ProjectMoved) => void;
  onSeen: () => void;
};

export function SponsorPool(props: SponsorPoolProps) {
  return (
    <WithPoolReads runtime={props.runtime} name={props.name} projectHref={`/projects/${props.listed.slug}`}>
      {(pool) => <SponsorDeposit {...props} pool={pool} />}
    </WithPoolReads>
  );
}

function SponsorDeposit({ name, project, listed, deployment, account, linked, closed, moved, onProjectMoved, onSeen, pool }: SponsorPoolProps & { pool: ShownRead<PoolFundingIndex> }) {
  const active = closed === undefined;
  const { read, period, turned, depositSaved, form } = usePoolDeposit({ pool, project, shown: listed, deployment, walletConfirmed: true, account, months: [linked], offers: (facts, saved) => (active ? takesSponsorMoney(facts, linked, saved) : saved) });
  const { nowMs, reading, arrived, facts, row, settledHere, reload } = read;
  const [deposited, setDeposited] = useState<{ readonly hash: string | undefined }>();
  const [lockKnown, setLockKnown] = useState<boolean>();
  const told = facts === undefined ? undefined : sponsorTold({ facts, asset: listed.rewardAsset, nowMs, timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone, linked });
  if (told !== undefined && told.awaitsLock !== lockKnown) setLockKnown(told.awaitsLock);
  const thanks = (deposited !== undefined || settledHere) && !depositSaved;
  const hash = deposited?.hash ?? (settledHere ? finalDepositOf(deployment)?.hash : undefined);
  return (
    <SponsorView
      name={name}
      projectHref={`/projects/${listed.slug}`}
      owner={deployment.owner}
      told={active ? told : undefined}
      closed={closed}
      awaitsLock={lockKnown ?? (row?.openPledgedGross ?? undefined) !== undefined}
      thanks={thanks}
      transaction={hash === undefined ? undefined : { hash, url: transactionUrl(deployment.network, hash) }}
      reading={active ? <ReadingState reading={reading} arrived={arrived} onRetry={reload} /> : null}
      notice={
        <>
          {moved}
          <PoolNotices turned={turned && !thanks && active} settled={false} onRetry={reload} />
        </>
      }
      onAgain={facts === undefined || form === undefined ? undefined : () => setDeposited(undefined)}
      deposit={
        form === undefined || thanks ? null : (
          <PublicVaultFunding
            key={`${deployment.vault}:${period}`}
            startOpen
            titled={false}
            sayWhenSent
            active={active}
            {...form}
            onProjectMoved={onProjectMoved}
            onChanged={() => {
              form.onChanged?.();
              onSeen();
            }}
            onFinalized={(settled, live, transaction) => {
              if (settled === "deposit") setDeposited({ hash: transaction });
              form.onFinalized(settled, live, transaction);
            }}
          />
        )
      }
    />
  );
}
