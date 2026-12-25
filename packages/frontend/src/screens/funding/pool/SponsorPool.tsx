// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"
import { useState } from "react";
import { takesSponsorMoney } from "../../../../gen/frontend__fundPool.ts";
import type { PageRuntime } from "../../../app/runtime.vibe";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
import type { ShownProject } from "../../projects/project.schema.ts";
import type { ShownRead } from "../../projects/reads.vibe";
import type { FundingDeployment, FundingProject } from "../vault/project.schema.ts";
import { PublicVaultFunding } from "../vault/PublicVaultFunding.tsx";
import { PoolNotices, ReadingState, WithPoolReads } from "./PoolReads.tsx";
import type { LinkMonths } from "./sponsorLink.ts";
import { sponsorTold } from "./sponsorTold.ts";
import { SponsorView } from "./SponsorView.tsx";
import { usePoolDeposit } from "./usePoolDeposit.ts";

export type SponsorPoolProps = {
  runtime: PageRuntime;
  name: string;
  project: FundingProject;
  listed: ShownProject;
  deployment: FundingDeployment;
  account: number;
  linked: LinkMonths;
};

export function SponsorPool(props: SponsorPoolProps) {
  return (
    <WithPoolReads runtime={props.runtime} name={props.name} projectHref={`/projects/${props.listed.slug}`}>
      {(pool) => <SponsorDeposit {...props} pool={pool} />}
    </WithPoolReads>
  );
}

function SponsorDeposit({ name, project, listed, deployment, account, linked, pool }: SponsorPoolProps & { pool: ShownRead<PoolFundingIndex> }) {
  const { read, period, turned, depositSaved, form } = usePoolDeposit({ pool, project, shown: listed, deployment, walletConfirmed: true, account, months: [linked], offers: (facts, saved) => takesSponsorMoney(facts, linked, saved) });
  const { nowMs, reading, facts, row, settledHere, reload } = read;
  const [deposited, setDeposited] = useState(false);
  const [lockKnown, setLockKnown] = useState<boolean>();
  const told = facts === undefined ? undefined : sponsorTold({ facts, asset: listed.rewardAsset, nowMs, timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone, linked });
  if (told !== undefined && told.awaitsLock !== lockKnown) setLockKnown(told.awaitsLock);
  const thanks = (deposited || settledHere) && !depositSaved;
  return (
    <SponsorView
      name={name}
      projectHref={`/projects/${listed.slug}`}
      owner={deployment.owner}
      told={told}
      awaitsLock={lockKnown ?? (row?.openPledgedGross ?? undefined) !== undefined}
      thanks={thanks}
      reading={<ReadingState reading={reading} onRetry={reload} />}
      notice={<PoolNotices turned={turned && !thanks} settled={false} onRetry={reload} />}
      onAgain={facts === undefined || form === undefined ? undefined : () => setDeposited(false)}
      deposit={
        form === undefined || thanks ? null : (
          <PublicVaultFunding
            key={`${deployment.vault}:${period}`}
            startOpen
            titled={false}
            sayWhenSent
            {...form}
            onFinalized={(settled, live) => {
              if (settled === "deposit") setDeposited(true);
              form.onFinalized(settled, live);
            }}
          />
        )
      }
    />
  );
}
