// spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { useState } from "react";
import { type FundFacts, keepsForm } from "../../../../gen/frontend__fundPool.ts";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
import type { ShownProject } from "../../projects/project.schema.ts";
import type { ShownRead } from "../../projects/reads.vibe";
import type { CountedFrom } from "../vault/countedDeposit.ts";
import type { SuggestedAmount } from "../vault/DepositAmount.tsx";
import { type Connection, savedRequestHeld } from "../vault/funding.vibe";
import type { FundingDeployment, FundingProject } from "../vault/project.schema.ts";
import { periodOf } from "../vault/savedPlans.ts";
import type { VaultActionsProps } from "../vault/VaultActions.tsx";
import { readClock } from "./clock.ts";
import { depositFinal, depositSent } from "./settledDeposit.ts";
import type { LinkMonths } from "./sponsorLink.ts";
import { suggestionsOf } from "./steps.ts";
import { type PoolReading, usePoolReading } from "./usePoolReading.ts";

export interface PoolDepositInput {
  readonly pool: ShownRead<PoolFundingIndex>;
  readonly project: FundingProject;
  readonly shown: ShownProject;
  readonly deployment: FundingDeployment | undefined;
  readonly walletConfirmed: boolean;
  readonly account: number;
  readonly months: ReadonlyArray<LinkMonths>;
  readonly offers: (facts: FundFacts, depositSaved: boolean) => boolean;
}

export type PoolDepositForm = Pick<VaultActionsProps, "project" | "deployment" | "period" | "account" | "pool" | "suggested" | "counted" | "onWallet" | "waiting" | "onChanged" | "onOutdated" | "onDepositSent" | "onFinalized">;

export interface PoolDeposit {
  readonly read: PoolReading;
  readonly period: string;
  readonly turned: boolean;
  readonly suggested: ReadonlyArray<SuggestedAmount> | undefined;
  readonly counted: CountedFrom | undefined;
  readonly depositSaved: boolean;
  readonly wallet: Connection | undefined;
  readonly setWallet: (wallet: Connection | undefined) => void;
  readonly outdated: () => void;
  readonly moveOn: () => void;
  readonly form: PoolDepositForm | undefined;
}

export function usePoolDeposit({ pool, project, shown, deployment, walletConfirmed, account, months, offers }: PoolDepositInput): PoolDeposit {
  const read = usePoolReading({ pool, project, shown, deployment, walletConfirmed });
  const { nowMs, facts, funding, row, settledHere, reload } = read;
  const [wallet, setWallet] = useState<Connection>();
  const [kept, setKept] = useState<ReadonlyArray<SuggestedAmount>>();
  const [opened, setOpened] = useState(() => ({ period: periodOf(nowMs), turned: false }));
  const [formShown, setFormShown] = useState(false);
  const period = periodOf(nowMs);
  if (opened.period !== period) {
    setOpened({ period, turned: true });
    setKept(undefined);
  }
  const fresh = facts === undefined ? [] : suggestionsOf(facts, shown.rewardAsset?.decimals ?? 6, nowMs, months);
  if (facts !== undefined && JSON.stringify(fresh) !== JSON.stringify(kept ?? [])) setKept(fresh);
  const suggested = fresh.length > 0 ? fresh : facts === undefined ? kept : undefined;
  const depositSaved = deployment !== undefined && savedRequestHeld(project, deployment, period, account);
  const offered = facts === undefined ? undefined : offers(facts, depositSaved);
  if (offered !== undefined && offered !== formShown) setFormShown(offered);
  const inUse = formShown && wallet !== undefined && !settledHere;
  const free = row?.freeBalance ?? undefined;
  const month = periodContaining(Math.floor(nowMs / 1000));
  const counted: CountedFrom | undefined = deployment === undefined ? { period: month, free: 0n } : free === undefined ? undefined : { period: month, free };
  const outdated = () => {
    readClock();
    reload();
  };
  const moveOn = () => setOpened((known) => (known.turned ? { ...known, turned: false } : known));
  const form: PoolDepositForm | undefined =
    deployment !== undefined && (offered ?? keepsForm(read.arrived !== undefined, depositSaved, inUse))
      ? {
          project,
          deployment,
          period,
          account,
          pool: funding.facts,
          suggested,
          counted,
          onWallet: setWallet,
          waiting: facts === undefined,
          onChanged: moveOn,
          onOutdated: outdated,
          onDepositSent: () => depositSent(deployment, free),
          onFinalized: (settled, live, hash) => {
            if (settled === "deposit") depositFinal(deployment, free, live, hash);
            reload();
          },
        }
      : undefined;
  return { read, period, turned: opened.turned, suggested, counted, depositSaved, wallet, setWallet, outdated, moveOn, form };
}
