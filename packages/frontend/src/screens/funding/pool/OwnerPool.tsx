// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "Saving the amount changes the reward alone"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
import { fromAmount } from "@repo/settlement/kernels/amounts";
import { Alert, Button, Skeleton, Status } from "@repo/ui";
import { Exit } from "effect";
import { useRef, useState } from "react";
import { monthAt, opensForm, targetsNow } from "../../../../gen/frontend__fundPool.ts";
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
import type { RewardChange } from "./amount.ts";
import { AmountStep } from "./AmountStep.tsx";
import { ConnectVaultWallet } from "./ConnectVaultWallet.tsx";
import { FundPoolFrame, FundPoolView } from "./FundPoolView.tsx";
import { walletConfirmedOn } from "./ownerAccess.vibe";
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

function ReadingState({ reading, onRetry }: { reading: PoolReading["reading"]; onRetry: () => void }) {
  if (reading === "Read") return null;
  if (reading === "Reading") return <Skeleton shape="form" count={3} label="Reading the vault's balance" />;
  const again = (
    <Button variant="outline" size="sm" onClick={onRetry}>
      {reading === "Unread" ? "Retry" : "Check again"}
    </Button>
  );
  return reading === "Unread" ? (
    <Alert variant="destructive" action={again}>
      The vault's balance could not be read, so nothing is asked for yet.
    </Alert>
  ) : (
    <Alert variant="info" action={again}>
      Reading the new vault's balance. This can take a few minutes.
    </Alert>
  );
}

function OwnerSteps({ runtime, base, managed, project, listed, githubId, loginHref, pool, onRevision, onReload }: OwnerPoolProps & { pool: ShownRead<PoolFundingIndex> }) {
  const deployment = deploymentsOf(project).find((candidate) => networkPays(candidate.network));
  const chain = listed.rewardAsset?.network;
  const [confirmed, setConfirmed] = useState<string>();
  const claims = useRun(runtime, deployment !== undefined || chain === undefined ? undefined : `fundWallet:${githubId}:${chain}`, () => walletConfirmedOn(chain ?? "base", githubId), "Your wallets could not be read.");
  const walletConfirmed = deployment !== undefined || (chain !== undefined && confirmed === chain) || (claims?.status === "done" && claims.value);
  const { nowMs, reading, facts, funding, row, reload } = usePoolReading({ pool, project, shown: listed, deployment, walletConfirmed });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState<Saving>({ status: "idle" });
  const savingRef = useRef(false);
  const [offer, setOffer] = useState<number>();
  const [wallet, setWallet] = useState<Connection>();
  const [recorded, setRecorded] = useState("");
  const [settledAt, setSettledAt] = useState<string>();
  const [kept, setKept] = useState<ReadonlyArray<SuggestedAmount>>();

  const account = Number(githubId);
  const period = periodOf(nowMs);
  const { manifest } = managed;
  const projectHref = `/projects/${manifest.slug}`;
  const decimals = listed.rewardAsset?.decimals ?? 6;
  const told = facts === undefined ? undefined : toldOf({ facts, asset: listed.rewardAsset, nowMs, timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone });
  const fresh = facts === undefined ? [] : suggestionsOf(facts, decimals);
  if (fresh.length > 0 && JSON.stringify(fresh) !== JSON.stringify(kept)) setKept(fresh);
  const suggested = fresh.length > 0 ? fresh : facts === undefined ? kept : undefined;
  const depositSaved = deployment !== undefined && savedRequestHeld(project, deployment, period);
  const free = row?.freeBalance?.toString() ?? "";
  const step = told?.step;
  const needsPolicy = project.escrow === undefined && (step === "StepWallet" || step === "StepVault");
  const choosing = step === "StepAmount" || needsPolicy || editing;

  const save = async (change: RewardChange) => {
    if (savingRef.current) return;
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
      told={told}
      onEditAmount={editing ? undefined : () => setEditing(true)}
      reading={<ReadingState reading={reading} onRetry={reload} />}
      notice={
        <>
          {recorded ? <Alert variant="info">{recorded}</Alert> : null}
          {settledAt !== undefined && settledAt === free ? <Status presentation={{ tone: "Notice", icon: "Clock", label: "Your deposit is in. The amounts here update within a few minutes." }} /> : null}
        </>
      }
      amount={
        choosing ? (
          <AmountStep key={managed.revision} managed={managed} nowMs={nowMs} saving={saving.status === "saving"} error={saving.status === "failed" ? saving.message : undefined} onSave={(change) => void save(change)} onCancel={step === "StepAmount" || needsPolicy ? undefined : cancel} />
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
        deployment !== undefined && (facts === undefined ? depositSaved : opensForm(facts, "StepDeposit", depositSaved)) ? (
          <VaultActions
            key={deployment.vault}
            depositOnly
            sayWhenSent
            project={project}
            deployment={deployment}
            period={period}
            account={account}
            loginHref={loginHref}
            pool={funding.facts}
            suggested={suggested}
            connectOffer={offer}
            onWallet={setWallet}
            onFinalized={() => {
              setSettledAt(free);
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
