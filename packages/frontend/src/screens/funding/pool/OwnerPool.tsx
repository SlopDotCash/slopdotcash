// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/fundPool.md, "Saving the amount changes the reward alone"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
import { fromAmount } from "@repo/settlement/kernels/amounts";
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { Alert, Button, Skeleton, Status } from "@repo/ui";
import { Exit } from "effect";
import { useRef, useState } from "react";
import { monthAt, nextStep, opensForm, targetsNow } from "../../../../gen/frontend__fundPool.ts";
import { useOnce } from "../../../app/hooks.ts";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { networkPays } from "../../../kernels/payingNetworks.ts";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
import { creationHeld } from "../../../wallets/owner/vaultSetup.vibe";
import type { ShownProject } from "../../projects/project.schema.ts";
import { projectReads, projectRuntime, type ShownRead } from "../../projects/reads.vibe";
import { failureMessage, useRun } from "../../setup/proposal/run.ts";
import { type CurrentRevision, publicationUnconfirmed, publishUpdate } from "../../setup/update/actions.vibe";
import type { Managed } from "../../setup/update/revision.ts";
import type { SuggestedAmount } from "../vault/DepositAmount.tsx";
import { type Connection, savedRequestHeld } from "../vault/funding.vibe";
import { deploymentsOf, type FundingProject } from "../vault/project.schema.ts";
import { periodOf } from "../vault/savedPlans.ts";
import { VaultActions } from "../vault/VaultActions.tsx";
import { VaultMonthLock } from "../vault/VaultMonthLock.tsx";
import { OwnerVaultSetup } from "../vault/VaultSetup.tsx";
import type { CountedFrom } from "../vault/countedDeposit.ts";
import type { RewardChange } from "./amount.ts";
import { AmountStep } from "./AmountStep.tsx";
import { readClock } from "./clock.ts";
import { ConnectVaultWallet } from "./ConnectVaultWallet.tsx";
import { FundPoolFrame, FundPoolView } from "./FundPoolView.tsx";
import { walletConfirmedOn } from "./ownerAccess.vibe";
import { depositFinal, depositSent } from "./settledDeposit.ts";
import { suggestionsOf, toldOf } from "./steps.ts";
import { type PoolReading, usePoolReading } from "./usePoolReading.ts";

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

type Saving = { readonly status: "idle" | "saving" } | { readonly status: "failed"; readonly message: string };

const walletsUnread = "Your saved wallets could not be read, so the next step is not known yet.";
const pendingCreation = "Wait until the vault is recorded, then change the amount.";

export function OwnerPool(props: OwnerPoolProps) {
  const reads = useOnce(projectRuntime(props.runtime), "reads", () => projectReads());
  if (reads.status === "done") return <OwnerSteps {...props} pool={reads.value.pool} />;
  const { manifest } = props.managed;
  return (
    <FundPoolFrame name={manifest.name} projectHref={`/projects/${manifest.slug}`}>
      {reads.status === "failed" ? <Alert variant="destructive">{reads.message}</Alert> : <Skeleton shape="form" count={3} label="Reading the pool" />}
    </FundPoolFrame>
  );
}

const readingText = {
  ReadingAgain: "The vault's balance is being read, so nothing is asked for yet. This can take a few minutes.",
  ReadingNewVault: "Reading the new vault's balance. This can take a few minutes.",
  Unread: "The vault's balance could not be read, so nothing is asked for yet.",
} as const;

function ReadingState({ reading, onRetry }: { reading: PoolReading["reading"]; onRetry: () => void }) {
  if (reading === "Read") return null;
  if (reading === "Reading") return <Skeleton shape="form" count={3} label="Reading the vault's balance" />;
  const again = (
    <Button variant="outline" size="sm" onClick={onRetry}>
      {reading === "Unread" ? "Retry" : "Check again"}
    </Button>
  );
  return (
    <Alert variant={reading === "Unread" ? "destructive" : "info"} action={again}>
      {readingText[reading]}
    </Alert>
  );
}

function PoolNotices({ recorded, turned, settled, onRetry }: { recorded: string; turned: boolean; settled: boolean; onRetry: () => void }) {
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
  const { nowMs, reading, facts, funding, row, newVaults, settledHere, reload } = usePoolReading({ pool, project, shown: listed, deployment, walletConfirmed });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState<Saving>({ status: "idle" });
  const savingRef = useRef(false);
  const [offer, setOffer] = useState<number>();
  const [wallet, setWallet] = useState<Connection>();
  const [recorded, setRecorded] = useState("");
  const [kept, setKept] = useState<ReadonlyArray<SuggestedAmount>>();
  const [opened, setOpened] = useState(() => ({ period: periodOf(nowMs), turned: false }));

  const [formShown, setFormShown] = useState(false);

  const account = Number(githubId);
  const period = periodOf(nowMs);
  if (opened.period !== period) {
    setOpened({ period, turned: true });
    setKept(undefined);
  }
  const { manifest } = managed;
  const projectHref = `/projects/${manifest.slug}`;
  const decimals = listed.rewardAsset?.decimals ?? 6;
  const told = facts === undefined ? undefined : toldOf({ facts, asset: listed.rewardAsset, nowMs, newVaults, timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone });
  const fresh = facts === undefined ? [] : suggestionsOf(facts, decimals, nowMs);
  if (fresh.length > 0 && JSON.stringify(fresh) !== JSON.stringify(kept)) setKept(fresh);
  const suggested = fresh.length > 0 ? fresh : facts === undefined ? kept : undefined;
  const depositSaved = deployment !== undefined && savedRequestHeld(project, deployment, period, account);
  const offersDeposit = facts === undefined ? undefined : opensForm(facts, "StepDeposit", depositSaved);
  if (offersDeposit !== undefined && offersDeposit !== formShown) setFormShown(offersDeposit);
  const inUse = formShown && wallet !== undefined && !settledHere;
  const free = row?.freeBalance ?? undefined;
  const month = periodContaining(Math.floor(nowMs / 1000));
  const counted: CountedFrom | undefined = deployment === undefined ? { period: month, free: 0n } : free === undefined ? undefined : { period: month, free };
  const outdated = () => {
    readClock();
    reload();
  };
  const moveOn = () => setOpened((known) => (known.turned ? { ...known, turned: false } : known));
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
          <ReadingState reading={reading} onRetry={reload} />
        )
      }
      notice={
        <PoolNotices recorded={recorded} turned={opened.turned} settled={settledHere} onRetry={reload} />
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
        deployment !== undefined && (offersDeposit ?? (depositSaved || inUse)) ? (
          <VaultActions
            key={`${deployment.vault}:${period}`}
            depositOnly
            titled={false}
            sayWhenSent
            project={project}
            deployment={deployment}
            period={period}
            account={account}
            loginHref={loginHref}
            pool={funding.facts}
            suggested={suggested}
            connectOffer={offer}
            counted={counted}
            onWallet={setWallet}
            waiting={facts === undefined}
            onChanged={moveOn}
            onOutdated={outdated}
            onDepositSent={() => depositSent(deployment, free)}
            onFinalized={(settled, live) => {
              if (settled === "deposit") depositFinal(deployment, free, live);
              reload();
            }}
          />
        ) : null
      }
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
