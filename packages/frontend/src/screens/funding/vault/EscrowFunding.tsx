// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"; spec/frontend/requests.md, "Only the current request may publish its validated result"; spec/frontend/ownerVault.md, "A withdrawal that would break the month's promise is refused on Slop's pages"; spec/frontend/monthLock.md, "The card appears only once the finalized read shows pledge support"; spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"; spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"; spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"; spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"; spec/frontend/projections.md, "Story: Let anyone fund a project from its public page and see who funded"
import { fromAmount, parseBaseUnits, toAmount } from "@repo/settlement/kernels/amounts";
import { type Period, periodContaining } from "@repo/settlement/kernels/calendar";
import { isChain } from "@repo/settlement/kernels/networks";
import { Alert, Checklist, cn, DataState, NetworkMark, sectionTitle, Skeleton } from "@repo/ui";
import { Hourglass } from "lucide-react";
import { useState } from "react";
import { type Coverage, fundersView, lessThanOneMonthText, monthsCovered, type PoolFacts, publicFunding } from "../../../../gen/frontend__projections.ts";
import { useMachine as useRead } from "../../../../gen/frontend__requests.react.ts";
import { useNow } from "../../../app/hooks.ts";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { useAddress } from "../../../app/useAddress.ts";
import { loginHrefFor, useSession } from "../../../app/useSession.ts";
import { viewActor } from "../../../session/session.vibe";
import { CHAIN_NAMES, formatRewardMinor, type NamedRewardAsset } from "../../../kernels/assetText.ts";
import type { FundingVault } from "../../../kernels/poolFunding.ts";
import { networkFeeText } from "../../../wallets/owner/networkFee.ts";
import { AutomaticMonthlyPayment } from "./AutomaticMonthlyPayment.tsx";
import { type Connection, fundersRuntime, type ProjectMoved, savedFundingOf, savedRequestHeld, showFunders, type TotalsRuntime, type VaultTotals as TotalsRead, totalsRuntime } from "./funding.vibe";
import { reloadTotalsOf, useSettled, useTotals } from "./hooks.ts";
import { deploymentsOf, type FundingDeployment, type FundingProject, monthlyCapAt, sameVault } from "./project.schema.ts";
import { PublicVaultFunding } from "./PublicVaultFunding.tsx";
import { periodOf } from "./savedPlans.ts";
import { VaultActions } from "./VaultActions.tsx";
import { VaultFunders } from "./VaultFunders.tsx";
import { VaultMonthLock } from "./VaultMonthLock.tsx";
import { OwnerVaultSetup } from "./VaultSetup.tsx";
import { VaultTotals } from "./VaultTotals.tsx";

export type EscrowFundingProps = {
  runtime: PageRuntime;
  project: FundingProject;
  listing?: PublicListing;
  pool?: PoolFacts;
  vaults?: ReadonlyArray<FundingVault>;
  reloadPool?: () => void;
  onVaultRegistered?: (notice: string | undefined) => void;
};

export type PublicListing = {
  active: boolean;
  rewardAsset?: NamedRewardAsset;
  networkPays: (network: string) => boolean;
};

type Snapshot = TotalsRead["snapshots"][number];

function snapshotOf(snapshots: ReadonlyArray<Snapshot>, deployment: FundingDeployment): Snapshot | undefined {
  return snapshots.find((shown) => shown.network === deployment.network && sameVault(deployment.network, shown.vault, deployment.vault));
}

const fundKey = (deployment: FundingDeployment) => `fund:${deployment.network}:${deployment.vault}`;

/** @throws {never} */
export function publicCoverage(project: FundingProject, snapshots: ReadonlyArray<Snapshot>, networkPays: (network: string) => boolean, period: Period): Coverage {
  const vaults = deploymentsOf(project)
    .filter((deployment) => networkPays(deployment.network))
    .map((deployment) => {
      const text = snapshotOf(snapshots, deployment)?.freeBalance;
      const free = text === null || text === undefined ? undefined : parseBaseUnits(text);
      return { recorded: true, read: free !== undefined, free: toAmount(free ?? 0n) };
    });
  return monthsCovered(project.reward.kind === "monthly-pool", toAmount(monthlyCapAt(project, period)), vaults);
}

/** @throws {never} */
export function coverageText(coverage: Coverage): string | undefined {
  if (coverage.tag === "NoCoverage") return undefined;
  const months = fromAmount(coverage.months);
  return months === 0n ? lessThanOneMonthText : `Covers ${months} ${months === 1n ? "month" : "months"}`;
}

function PublicFunders({ projectId, revision, asset }: { projectId: string; revision: number; asset?: NamedRewardAsset }) {
  const runtime = fundersRuntime(projectId);
  const read = useRead(runtime);
  const [attempt, setAttempt] = useState(0);
  const loaded = useSettled(runtime, `funders:${revision}:${attempt}`, () => showFunders(projectId));
  const view = fundersView(true, read.state?.status ?? "Idle");
  return <VaultFunders view={view} funders={(view === "FundersListed" || view === "FundersStale") && loaded.status === "done" ? loaded.value : undefined} asset={asset} onRetry={() => setAttempt((count) => count + 1)} />;
}

function FundingTotals({ runtime, projectId, asset }: { runtime: TotalsRuntime; projectId: string; asset?: NamedRewardAsset }) {
  const read = useRead(runtime);
  const totals = useTotals(runtime, projectId);
  const status = read.state?.status ?? "Loading";
  const rows = totals?.snapshots.map((snapshot) => <VaultTotals key={`${snapshot.network}:${snapshot.vault}`} snapshot={snapshot} asset={asset} />);
  const empty = !rows?.length;
  if (status === "Loading" && empty) return <Skeleton shape="metrics" label="Loading vault totals" />;
  const pending = (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Hourglass aria-hidden="true" className="size-4" />
      Pending: the vault exists and its balance shows here within a few minutes.
    </p>
  );
  if (status === "Empty" || (status === "Current" && empty)) return pending;
  return (
    <DataState status={status} onRetry={() => reloadTotalsOf(runtime, projectId)} skeleton={rows}>
      {empty ? pending : rows}
    </DataState>
  );
}

type DeploymentProps = {
  project: FundingProject;
  deployment: FundingDeployment;
  period: string;
  now: Period;
  account: number;
  githubId: string;
  loginHref: string;
  pool: PoolFacts | undefined;
  row: FundingVault | undefined;
  totals: TotalsRead | undefined;
  onFinalized: () => void;
  onLocked: () => void;
};

function DeploymentFunding({ project, deployment, period, now, account, githubId, loginHref, pool, row, totals, onFinalized, onLocked }: DeploymentProps) {
  const [wallet, setWallet] = useState<Connection>();
  const monthlyPool = project.reward.kind === "monthly-pool";
  const pledgeSupport = row?.openPledgedGross !== undefined && row.openPledgedGross !== null;
  const snapshot = snapshotOf(totals?.snapshots ?? [], deployment);
  return (
    <div className="flex flex-col gap-4">
      <VaultActions project={project} deployment={deployment} period={period} account={account} loginHref={loginHref} pool={pool} pledgeSupport={pledgeSupport} onWallet={setWallet} onFinalized={onFinalized} />
      {monthlyPool && pledgeSupport && row !== undefined && snapshot !== undefined && account !== 0 ? (
        <VaultMonthLock
          project={project}
          deployment={deployment}
          period={period}
          row={row}
          free={snapshot.freeBalance === null ? null : BigInt(snapshot.freeBalance)}
          decimals={snapshot.assetDecimals}
          wallet={wallet}
          monthlyMinor={monthlyCapAt(project, now)}
          onLocked={onLocked}
        />
      ) : null}
      {monthlyPool ? <AutomaticMonthlyPayment project={project} deployment={deployment} period={period} account={account} githubId={githubId} onFinalized={onFinalized} /> : null}
    </div>
  );
}

function VaultSteps({ chain, created, deposited }: { chain: string | undefined; created: boolean; deposited: boolean }) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      <Checklist
        aria-label="Set up your vault"
        items={[
          { id: "create", label: "1. Create the vault", status: created ? "SetupReady" : "SetupMissing", value: created ? undefined : `Your wallet needs ${networkFeeText(chain)} for a one-time network fee.` },
          { id: "deposit", label: "2. Deposit", status: deposited ? "SetupReady" : "SetupMissing", value: "Use Review deposit below. Money sent straight to the vault's address does not count." },
        ]}
      />
      <p className="text-sm text-muted-foreground">
        Auto-pay is set when you create the vault, so there is nothing to save.{" "}
        <a className="text-primary underline underline-offset-4" href="/how-it-works#fund-your-project">
          How funding works
        </a>
      </p>
    </div>
  );
}

export function EscrowFunding({ runtime, project: opened, listing, pool, vaults, reloadPool, onVaultRegistered }: EscrowFundingProps) {
  const [moved, setMoved] = useState<ProjectMoved>();
  const [movedText, setMovedText] = useState("");
  const [checksSaved, setChecksSaved] = useState<ReadonlyArray<string>>([]);
  const project = moved?.project ?? opened;
  const active = moved?.active ?? listing?.active ?? false;
  const deployments = deploymentsOf(project);
  const totals = totalsRuntime(project.id);
  const shownTotals = useTotals(totals, project.id);
  const shown = useSession(runtime);
  const address = useAddress();
  const nowMs = useNow();
  const [revision, setRevision] = useState(0);
  const [registrationNotice, setRegistrationNotice] = useState("");
  const movedNotice = movedText === "" ? null : <Alert variant="warn">{movedText}</Alert>;
  if (listing !== undefined && deployments.length === 0) return movedNotice;
  const period = periodOf(nowMs);
  const account = shown ? viewActor(shown.view) : 0;
  const githubId = shown?.view.status === "signedIn" ? shown.view.session.githubId : "";
  const loginHref = shown ? loginHrefFor(shown, address) : "";
  const refresh = () => reloadTotalsOf(totals, project.id);
  const refreshOwnerFunding = () => {
    refresh();
    reloadPool?.();
  };
  const deposited = () => {
    refresh();
    setRevision((count) => count + 1);
  };
  const now = periodContaining(Math.floor(nowMs / 1000));
  const snapshots = shownTotals?.snapshots ?? [];
  const covered = listing === undefined || shownTotals === undefined ? undefined : coverageText(publicCoverage(project, snapshots, listing.networkPays, now));
  const savedHere = (deployment: FundingDeployment) => savedRequestHeld(project, deployment, period, account);
  const held = listing === undefined ? [] : deployments.filter((deployment) => !checksSaved.includes(fundKey(deployment)) && savedHere(deployment)).map(fundKey);
  if (held.length > 0) setChecksSaved([...checksSaved, ...held]);
  const onRecord = (deployment: FundingDeployment) => snapshotOf(snapshots, deployment) !== undefined;
  const offered = (deployment: FundingDeployment) => publicFunding(active, onRecord(deployment), savedFundingOf(savedHere(deployment), false, "")) !== "OfferNothing";
  const fundable = listing === undefined ? [] : deployments.filter((deployment) => offered(deployment) || checksSaved.includes(fundKey(deployment)));
  const chain = project.escrow?.chain;
  const funded = snapshots.some((snapshot) => BigInt(snapshot.totalDeposited) > 0n);
  const guided = listing === undefined && account > 0 && project.reward.kind === "monthly-pool" && !funded;
  return (
    <section className="flex flex-col gap-4" aria-label="Project escrow">
      <h2 className={cn(sectionTitle, "flex items-center gap-3")}>
        Project vault {chain && isChain(chain) ? <NetworkMark network={CHAIN_NAMES[chain]} showName={false} /> : null}
      </h2>
      {guided ? <VaultSteps chain={chain} created={deployments.length > 0} deposited={funded} /> : null}
      {deployments.length === 0 && account > 0 && onVaultRegistered !== undefined ? (
        <OwnerVaultSetup
          project={project}
          account={account}
          githubId={githubId}
          loginHref={loginHref}
          onRegistered={(notice) => {
            setRegistrationNotice(notice ?? "");
            onVaultRegistered(notice);
          }}
        />
      ) : deployments.length === 0 ? (
        <Alert variant="warn" announcement="Polite">
          No vault yet. Payments are not guaranteed.
        </Alert>
      ) : (
        <>
          {registrationNotice ? <Alert variant="info">{registrationNotice}</Alert> : null}
          <FundingTotals runtime={totals} projectId={project.id} asset={listing?.rewardAsset} />
          {listing !== undefined && covered !== undefined ? (
            <p className="text-sm text-muted-foreground">
              {covered} at {formatRewardMinor(monthlyCapAt(project, now), listing.rewardAsset)} a month
            </p>
          ) : null}
          {movedNotice}
          {fundable.map((deployment) => (
            <PublicVaultFunding
              key={fundKey(deployment)}
              project={project}
              deployment={deployment}
              period={period}
              account={account}
              active={active && onRecord(deployment)}
              showNetwork={fundable.length > 1}
              onProjectMoved={(change) => {
                setMoved(change);
                setMovedText(change.message);
              }}
              onChanged={() => setMovedText("")}
              onFinalized={deposited}
            />
          ))}
          {listing !== undefined && snapshots.length > 0 ? <PublicFunders projectId={project.id} revision={revision} asset={listing.rewardAsset} /> : null}
          {listing !== undefined
            ? null
            : deployments.map((deployment) => (
                <DeploymentFunding
                  key={`${deployment.network}:${deployment.vault}`}
                  project={project}
                  deployment={deployment}
                  period={period}
                  now={now}
                  account={account}
                  githubId={githubId}
                  loginHref={loginHref}
                  pool={pool}
                  row={vaults?.find((vault) => vault.network === deployment.network && sameVault(deployment.network, vault.vault, deployment.vault))}
                  totals={shownTotals}
                  onFinalized={refreshOwnerFunding}
                  onLocked={refreshOwnerFunding}
                />
              ))}
        </>
      )}
    </section>
  );
}
