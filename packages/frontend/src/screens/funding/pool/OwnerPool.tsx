// spec/frontend/fundPool.md, "A project that is not on Slop tells its owner what is missing and anybody else only that it is not here"; spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/fundPool.md, "Saving the amount changes the reward alone"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"; spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
import { fromAmount } from "@repo/settlement/kernels/amounts";
import { Alert, Button, Skeleton } from "@repo/ui";
import { Exit } from "effect";
import { useRef, useState } from "react";
import { type FundFacts, monthAt, nextStep, opensForm, targetsNow } from "../../../../gen/frontend__fundPool.ts";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { networkPays } from "../../../kernels/payingNetworks.ts";
import { writeClipboard } from "../../../platform/navigatorClipboard.ts";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
import { creationHeld } from "../../../wallets/owner/vaultSetup.vibe";
import { useShownRead } from "../../projects/hooks.ts";
import type { ShownProject } from "../../projects/project.schema.ts";
import type { ShownRead } from "../../projects/reads.vibe";
import { projectListing } from "../../projects/summary.ts";
import { failureMessage, useRun } from "../../setup/proposal/run.ts";
import { type CurrentRevision, publicationUnconfirmed, publishUpdate } from "../../setup/update/actions.vibe";
import type { Managed } from "../../setup/update/revision.ts";
import { deploymentsOf, type FundingProject } from "../vault/project.schema.ts";
import { VaultActions } from "../vault/VaultActions.tsx";
import { VaultMonthLock } from "../vault/VaultMonthLock.tsx";
import { OwnerVaultSetup } from "../vault/VaultSetup.tsx";
import type { RewardChange } from "./amount.ts";
import { AmountStep } from "./AmountStep.tsx";
import { ConnectVaultWallet } from "./ConnectVaultWallet.tsx";
import { CopySponsorLink } from "./CopySponsorLink.tsx";
import { FundPoolView } from "./FundPoolView.tsx";
import { walletConfirmedOn } from "./ownerAccess.vibe";
import { PoolNotices, ReadingState, WithPoolReads } from "./PoolReads.tsx";
import { depositFinal } from "./settledDeposit.ts";
import { SlopStanding } from "./SlopStanding.tsx";
import { toldOf } from "./steps.ts";
import { usePoolDeposit } from "./usePoolDeposit.ts";

export type OwnerPoolProps = {
  runtime: PageRuntime;
  base: CurrentRevision;
  managed: Managed;
  project: FundingProject;
  listed: ShownProject;
  githubId: string;
  loginHref: string;
  onRevision: (revision: CurrentRevision) => void;
  onReload: () => void;
};

const ownerMonths = [1, 3] as const;
const ownerDeposits = (facts: FundFacts, depositSaved: boolean) => opensForm(facts, "StepDeposit", depositSaved);

type Saving = { readonly status: "idle" | "saving" } | { readonly status: "failed"; readonly message: string };

const walletsUnread = "Your saved wallets could not be read, so the next step is not known yet.";
const pendingCreation = "Wait until the vault is recorded, then change the amount.";

export function OwnerPool(props: OwnerPoolProps) {
  const { manifest } = props.managed;
  return (
    <WithPoolReads runtime={props.runtime} name={manifest.name} projectHref={`/projects/${manifest.slug}`}>
      {(pool) => <OwnerSteps {...props} pool={pool} />}
    </WithPoolReads>
  );
}

function WalletsUnread({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert
      variant="destructive"
      action={
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      }
    >
      {walletsUnread}
    </Alert>
  );
}

function OwnerSteps({ runtime, base, managed, project, listed, githubId, loginHref, pool, onRevision, onReload }: OwnerPoolProps & { pool: ShownRead<PoolFundingIndex> }) {
  const deployment = deploymentsOf(project).find((candidate) => networkPays(candidate.network));
  const chain = listed.rewardAsset?.network;
  const [confirmed, setConfirmed] = useState<string>();
  const [walletReads, setWalletReads] = useState(0);
  const claims = useRun(runtime, deployment !== undefined || chain === undefined ? undefined : `fundWallet:${githubId}:${chain}:${walletReads}`, () => walletConfirmedOn(chain ?? "base", githubId), walletsUnread);
  const walletConfirmed = deployment !== undefined || (chain !== undefined && confirmed === chain) || (claims?.status === "done" && claims.value);
  const account = Number(githubId);
  const { read, period, turned, suggested, counted, wallet, setWallet, outdated, moveOn, form } = usePoolDeposit({ pool, project, shown: listed, deployment, walletConfirmed, account, months: ownerMonths, offers: ownerDeposits });
  const { nowMs, reading, arrived, facts, row, newVaults, settledHere, reload } = read;
  const funding = useShownRead(pool, "all");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState<Saving>({ status: "idle" });
  const savingRef = useRef(false);
  const [offer, setOffer] = useState<number>();
  const [recorded, setRecorded] = useState("");
  const { manifest } = managed;
  const projectHref = `/projects/${manifest.slug}`;
  const decimals = listed.rewardAsset?.decimals ?? 6;
  const told = facts === undefined ? undefined : toldOf({ facts, asset: listed.rewardAsset, nowMs, newVaults, timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone });
  const walletsPending = facts !== undefined && !facts.vault.exists && !walletConfirmed && claims !== undefined && claims.status !== "done" && nextStep(facts) === "StepWallet";
  const step = walletsPending ? undefined : told?.step;
  const needsPolicy = project.escrow === undefined && (step === "StepWallet" || step === "StepVault");
  const choosing = step === "StepAmount" || needsPolicy || editing;

  const save = async (change: RewardChange) => {
    if (savingRef.current) return;
    moveOn();
    if (creationHeld(base.projectId)) return setSaving({ status: "failed", message: pendingCreation });
    savingRef.current = true;
    setSaving({ status: "saving" });
    const exit = await runtime.runPromiseExit(publishUpdate({ projectId: base.projectId, ...change, actor: githubId }));
    savingRef.current = false;
    if (Exit.isSuccess(exit)) {
      const { revision, manifest: published } = exit.value.project;
      setSaving({ status: "idle" });
      setEditing(false);
      return onRevision({ projectId: base.projectId, revision, manifest: published });
    }
    const failure = Exit.findErrorOption(exit);
    if (failure._tag === "Some" && failure.value._tag === "EditorRefused" && failure.value.staleRevision) onReload();
    setSaving({ status: "failed", message: failureMessage(exit.cause, publicationUnconfirmed) });
  };
  const cancel = () => {
    setEditing(false);
    setSaving({ status: "idle" });
  };

  return (
    <FundPoolView
      name={manifest.name}
      projectHref={projectHref}
      settingsHref={`${projectHref}/manage`}
      paused={listed.status === "paused"}
      told={walletsPending ? undefined : told}
      onEditAmount={
        editing
          ? undefined
          : () => {
              moveOn();
              setEditing(true);
            }
      }
      reading={
        walletsPending ? (
          claims?.status === "failed" ? <WalletsUnread onRetry={() => setWalletReads((count) => count + 1)} /> : <Skeleton shape="form" count={3} label="Reading your wallets" />
        ) : settledHere ? null : (
          <ReadingState reading={reading} arrived={arrived} onRetry={reload} />
        )
      }
      notice={
        <>
        <SlopStanding facts={projectListing({ project: listed, read: { status: funding.status, vaults: funding.value?.get(project.id) }, networkPays, nowMs })} nowMs={nowMs} />
        <PoolNotices recorded={recorded} turned={turned} settled={settledHere} onRetry={reload} />
        </>
      }
      amount={
        choosing ? (
          <AmountStep managed={managed} nowMs={nowMs} saving={saving.status === "saving"} error={saving.status === "failed" ? saving.message : undefined} onSave={(change) => void save(change)} onCancel={step === "StepAmount" || needsPolicy ? undefined : cancel} />
        ) : null
      }
      setup={
        (step === "StepWallet" || step === "StepVault") && !needsPolicy ? (
          <OwnerVaultSetup
            project={project}
            account={account}
            githubId={githubId}
            loginHref={loginHref}
            suggested={suggested}
            counted={counted}
            onOutdated={outdated}
            onDepositFinal={(vault, live) => depositFinal(vault, undefined, live)}
            onConnected={setOffer}
            onConfirmed={() => setConfirmed(chain)}
            onRegistered={(notice) => {
              setRecorded(notice ?? "");
              onReload();
              reload();
            }}
          />
        ) : null
      }
      deposit={
        form === undefined ? null : <VaultActions key={`${form.deployment.vault}:${period}`} depositOnly titled={false} sayWhenSent loginHref={loginHref} connectOffer={offer} {...form} />
      }
      share={step === "StepDeposit" ? <CopySponsorLink origin={location.origin} slug={manifest.slug} open={listed.status === "active"} onCopy={writeClipboard} /> : null}
      lock={
        deployment !== undefined && facts !== undefined && step === "StepLock" && targetsNow(facts) && row !== undefined ? (
          <>
            <p className="text-foreground">A locked month cannot be withdrawn or lowered.</p>
            {wallet === undefined ? <ConnectVaultWallet project={project} deployment={deployment} period={period} account={account} onWallet={setWallet} /> : null}
            <VaultMonthLock project={project} deployment={deployment} period={period} row={row} free={row.freeBalance} decimals={decimals} wallet={wallet} monthlyMinor={fromAmount(monthAt(facts, 0).cap)} onLocked={reload} />
          </>
        ) : null
      }
    />
  );
}
