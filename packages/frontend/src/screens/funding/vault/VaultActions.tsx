// spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/ownerVault.md, "A flow sends only after storage saves its attempt"; spec/frontend/ownerVault.md, "A withdrawal that would break the month's promise is refused on Slop's pages"; spec/frontend/ownerVault.md, "A timer asks only for a wallet-returned hash the owner is not editing"; spec/frontend/batchedDeposit.md, "Capabilities that require a wallet upgrade use the separate-signature path"; spec/frontend/batchedDeposit.md, "Included or missing-event evidence leaves verification pending"; spec/settlement/vault.md, "Only the fixed refund destination receives free funds"; spec/settlement/escrow.md, "Only the owner withdraws unused free funds, to itself, less a 2% fee rounded up"; spec/frontend/composition.md, "A focus identity refresh changes the account only through sign-in or sign-out"; spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"; spec/frontend/projections.md, "The public page offers only a deposit, after the no-refund disclosure"; spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"; spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"; spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { Address, Alert, Button, Card, CardTitle, NetworkMark, isMarkedNetwork, RadioGroup, Status } from "@repo/ui";
import { Effect, type ManagedRuntime } from "effect";
import { useRef, useState, useSyncExternalStore } from "react";
import { useMounted } from "../../../app/hooks.ts";
import type { Batch } from "../../../../gen/frontend__batchedDeposit.ts";
import { useMachine as useBatch } from "../../../../gen/frontend__batchedDeposit.react.ts";
import { type PoolFacts, publicFunding } from "../../../../gen/frontend__projections.ts";
import { actor, type Flow, visibleTo } from "../../../../gen/frontend__ownerVault.ts";
import { useMachine as useVault } from "../../../../gen/frontend__ownerVault.react.ts";
import { formatAssetAmount, networkLabel } from "../../../kernels/assetText.ts";
import { transactionUrl } from "../../../kernels/explorers.ts";
import type { PayoutPolicy } from "../../../kernels/payout.ts";
import { familyOf } from "../../../wallets/owner/commitments.vibe";
import { type DepositStep, stepOf } from "../../../wallets/owner/provisionalVault.vibe";
import {
  type ActionReview,
  type Connection,
  checkSaved,
  confirmTransferUnsent,
  connectShared,
  connectWallet,
  enterTransferHash,
  fundingMessages,
  lookupBatch,
  observeBatch,
  type Outcome,
  recoverBatch,
  type DepositSubject,
  movedOnReturn,
  type ProjectMoved,
  reviewStanding,
  type StandingReview,
  savedAction,
  savedFundingOf,
  sendAction,
  vaultRuntime,
  type VaultRuntime,
  watchBatch,
  watchSaved,
  followVault,
  unreadableSaved,
  clearUnreadableSaved,
  tabHidden,
} from "./funding.vibe";
import { ContractDetails } from "./ContractDetails.tsx";
import { alreadyHeld, type CountedFrom, cameIn, reviewFor } from "./countedDeposit.ts";
import { DepositAmount, type DepositPick, type SuggestedAmount, useDepositAmount } from "./DepositAmount.tsx";
import { type Settled, run, useAction, useSettled, useTabHidden, useWalletOffers } from "./hooks.ts";
import { PendingCheck } from "./PendingCheck.tsx";
import type { FundingDeployment, FundingProject } from "./project.schema.ts";
import { useReturns } from "./returns.ts";
import { VaultWallet } from "./VaultWallet.tsx";
import { receivedSince } from "../../../wallets/owner/sendGuard.ts";

export type VaultActionsProps = {
  project: FundingProject;
  deployment: FundingDeployment;
  period: string;
  account: number;
  loginHref?: string;
  payoutPolicy?: PayoutPolicy;
  canDeposit?: boolean;
  pool?: PoolFacts;
  pledgeSupport?: boolean;
  depositOnly?: boolean;
  active?: boolean;
  onProjectMoved?: (moved: ProjectMoved) => void;
  suggested?: ReadonlyArray<SuggestedAmount>;
  connectOffer?: number;
  counted?: CountedFrom;
  titled?: boolean;
  sayWhenSent?: boolean;
  onWallet?: (connection: Connection | undefined) => void;
  waiting?: boolean;
  onChanged?: () => void;
  onOutdated?: () => void;
  onDepositSent?: () => void;
  onFinalized: (settled?: Operation, free?: bigint, hash?: string) => void;
};

type Operation = "deposit" | "withdraw";

export const resetNote = "Reset the existing token allowance to zero first.";

export function signLabel(step: DepositStep, operation: Operation): string {
  if (step === "batch") return "Approve and deposit in wallet";
  if (step === "reset") return "Reset token allowance in wallet";
  if (step === "approve") return "Approve exact token amount in wallet";
  return operation === "deposit" ? "Confirm deposit in wallet" : "Confirm withdrawal in wallet";
}

let reviews = 0;

const live = new Set(["Awaiting", "Sent", "Unclear"]);
const batchLive = new Set<Batch["phase"]>(["IntentSaved", "WalletReference", "Uncertain", "HashKnown"]);

interface Following {
  shown: Settled<unknown>;
  readonly subscribe: (notify: () => void) => () => void;
}

const following = new WeakMap<object, Map<string, Following>>();

function followingOf<A, E, R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, key: string, work: () => Effect.Effect<A, E, R>): Following {
  const keyed = following.get(runtime) ?? new Map<string, Following>();
  following.set(runtime, keyed);
  const known = keyed.get(key);
  if (known) return known;
  const listeners = new Set<() => void>();
  const entry: Following = {
    shown: { status: "running" },
    subscribe: (notify) => {
      listeners.add(notify);
      void run(runtime, work()).then((done) => {
        entry.shown = done.ok ? { status: "done", value: done.value } : { status: "failed", message: done.message };
        for (const listener of listeners) listener();
      });
      return () => listeners.delete(notify);
    },
  };
  keyed.set(key, entry);
  return entry;
}

export function useFollowed<A, E, R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, key: string, work: () => Effect.Effect<A, E, R>): Settled<A> {
  const entry = followingOf(runtime, key, work);
  return useSyncExternalStore(entry.subscribe, () => entry.shown, () => entry.shown) as Settled<A>;
}

export const sentStatus = (action: string) => `${action === "Deposit" ? "Sent" : `${action} sent`}, no need to send it again`;

export function NetworkName({ network }: { network: string }) {
  const label = networkLabel(network);
  return isMarkedNetwork(label) ? <NetworkMark network={label} size="sm" /> : <span>{label}</span>;
}

function SharedWallet({ runtime, offer, withdrawOnly, onSettled }: { runtime: VaultRuntime; offer: number; withdrawOnly: boolean; onSettled: (connection: Connection | undefined) => void }) {
  useMounted(runtime, () =>
    Effect.flatMap(Effect.match(connectShared(offer, withdrawOnly), { onFailure: () => undefined, onSuccess: (connection) => connection }), (connection) => Effect.sync(() => onSettled(connection))),
  );
  return null;
}

type Approval = { readonly id: number; readonly connection: Connection; readonly amount: string; readonly free: bigint | undefined };

function useApprovedReview<E, R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, approval: Approval | undefined, review: (approval: Approval) => Effect.Effect<StandingReview, E, R>, open: (reviewed: StandingReview, openedFree: bigint | undefined) => void) {
  return useSettled(runtime, `approved:${approval?.id ?? 0}`, () => (approval === undefined ? Effect.void : Effect.map(review(approval), (reviewed) => open(reviewed, approval.free))));
}

function useStanding(runtime: VaultRuntime, reviewed: DepositSubject, idle: boolean, closeReview: () => void, onProjectMoved: ((moved: ProjectMoved) => void) | undefined) {
  const subject = onProjectMoved === undefined ? undefined : reviewed;
  const moved = (change: ProjectMoved) => {
    closeReview();
    onProjectMoved?.(change);
  };
  const returns = useReturns();
  useSettled(runtime, `stands:${idle ? (returns ?? "no") : "no"}`, () =>
    subject === undefined || !idle || returns === undefined ? Effect.void : Effect.map(movedOnReturn(subject), (change) => (change === undefined ? undefined : moved(change))),
  );
  return [subject, moved] as const;
}

type OpenedReview = { readonly id: number; readonly counted: bigint | undefined };

function useRisenReview(runtime: VaultRuntime, opened: OpenedReview, shown: ActionReview | undefined, countedFree: bigint | undefined, close: (from: bigint, to: bigint, decimals: number) => void) {
  const held = shown === undefined ? undefined : heldIn(shown);
  const from = held?.free ?? undefined;
  const rose = from !== undefined && opened.counted !== undefined && countedFree !== undefined && cameIn(opened.counted, from, countedFree);
  useSettled(runtime, `rose:${rose ? opened.id : 0}`, () => Effect.sync(() => (rose && held !== undefined ? close(from, countedFree, held.decimals) : undefined)));
}

function SignInToFund({ title, network, loginHref }: { title: string; network: string; loginHref: string }) {
  return (
    <Card className="flex flex-col gap-3">
      <VaultTitle title={title} network={network} />
      <Button asChild variant="secondary">
        <a href={loginHref}>Sign in with GitHub</a>
      </Button>
    </Card>
  );
}

export function ArrivingDeposit({ message, busy, onCheck }: { message: string; busy: boolean; onCheck: () => void }) {
  return message === "" ? null : (
    <Alert
      variant="info"
      action={
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onCheck}>
          Check again
        </Button>
      }
    >
      {message}
    </Alert>
  );
}

function ActionNotices({ failed, notice, unreadable, busy, onClear }: { failed: string; notice: string; unreadable: boolean; busy: boolean; onClear: () => void }) {
  return (
    <>
      {failed ? <Alert variant="destructive">{failed}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}
      {unreadable ? (
        <Button variant="secondary" disabled={busy} onClick={onClear}>
          I checked wallet activity; clear the unreadable local record
        </Button>
      ) : null}
    </>
  );
}

function choicesOf(funding: ReturnType<typeof publicFunding> | undefined, canDeposit: boolean, canWithdraw: boolean): Operation[] {
  if (funding === "OfferNothing") return [];
  if (funding !== undefined) return ["deposit"];
  return [...(canDeposit ? (["deposit"] as const) : []), ...(canWithdraw ? (["withdraw"] as const) : [])];
}

function useVaultAct(runtime: VaultRuntime) {
  const { busy, error, notice, setNotice, act: ownerAct } = useAction(runtime);
  const [autoError, setAutoError] = useState("");
  const [arriving, setArriving] = useState("");
  const act: typeof ownerAct = (work, then) => {
    setAutoError("");
    setArriving("");
    return ownerAct(work, then);
  };
  return { busy, error, notice, setNotice, act, autoError, setAutoError, arriving, setArriving };
}

function SavedRequest({ batched, transfer, savedLabel, sent, network, solana, wallet, busy, act, settle, onCleared }: {
  batched: Batch | undefined;
  transfer: Flow | undefined;
  savedLabel: string;
  sent: boolean;
  network: string;
  solana: boolean;
  wallet: Connection | undefined;
  busy: boolean;
  act: ReturnType<typeof useVaultAct>["act"];
  settle: (outcome: Outcome) => void;
  onCleared: () => void;
}) {
  if (batched !== undefined)
    return (
      <BatchPending
        batch={batched}
        sent={sent}
        network={network}
        canCheck={wallet !== undefined}
        busy={busy}
        onLookup={() => wallet && act(lookupBatch(wallet), settle)}
        onObserve={() => wallet && act(observeBatch(wallet), settle)}
        onRecover={(candidate) => wallet && act(recoverBatch(wallet, candidate), settle)}
      />
    );
  if (transfer === undefined) return null;
  return (
    <PendingCheckPanel
      action={savedLabel}
      sent={sent}
      hash={transfer.slot.hash || transfer.slot.candidate}
      network={network}
      solana={solana}
      canCheck={wallet !== undefined}
      busy={busy}
      unclear={transfer.phase === "Unclear"}
      entered={transfer.slot.hash === ""}
      onCheck={() => wallet && act(checkSaved(wallet), ({ outcome }) => settle(outcome))}
      onEnterHash={(candidate) => wallet && act(enterTransferHash(wallet, candidate), ({ outcome }) => settle(outcome))}
      onConfirmUnsent={() => act(confirmTransferUnsent(), onCleared)}
    />
  );
}

export function VaultActions({ project, deployment, period, account, loginHref, payoutPolicy = "ordinary", canDeposit = true, pool, pledgeSupport = false, depositOnly = false, active = true, onProjectMoved, suggested, connectOffer, counted, titled = true, sayWhenSent = false, waiting = false, onWallet, onChanged, onOutdated, onDepositSent, onFinalized }: VaultActionsProps) {
  const runtime = vaultRuntime(project, deployment, period, payoutPolicy);
  const followed = useFollowed(runtime, `follow:${account}`, () => followVault(account));
  useTabHidden(runtime, tabHidden);
  const vault = useVault(runtime);
  const batch = useBatch(runtime);
  const offers = useWalletOffers(runtime);
  const { busy, error, notice, setNotice, act, autoError, setAutoError, arriving, setArriving } = useVaultAct(runtime);
  const [cleared, setCleared] = useState(0);
  const unreadable = useSettled(runtime, `unreadable:${cleared}`, () => unreadableSaved());
  const [wallet, setWallet] = useState<Connection>();
  const [chosen, setChosen] = useState<Operation>("deposit");
  const [offered, setOffered] = useState<number>();
  const [review, setReview] = useState<ActionReview>();
  const [opened, setOpened] = useState<OpenedReview>({ id: 0, counted: undefined });
  const openedFreeRef = useRef<bigint>(undefined);
  const [approval, setApproval] = useState<Approval>();
  const family = familyOf(deployment);
  const solana = family === "solana";
  const network = networkLabel(deployment.network);
  const isOwner = wallet !== undefined && wallet.address.toLowerCase() === deployment.owner.toLowerCase();
  const promiseUnread = project.reward.kind === "monthly-pool" && pool === undefined && !pledgeSupport;
  const transfer = vault.state?.transfer;
  const batched = batch.state;
  const pendingTransfer = transfer !== undefined && live.has(transfer.phase) && visibleTo(transfer, account);
  const pendingBatch = batched !== undefined && vault.state !== undefined && batchLive.has(batched.phase) && batched.owner === actor(vault.state);
  const label = useSettled(runtime, `label:${transfer?.slot.identity ?? ""}:${cleared}`, () => savedAction());
  const savedLabel = label.status === "done" ? label.value : "Transaction";
  const funding = depositOnly ? publicFunding(active, true, savedFundingOf(pendingBatch, pendingTransfer, savedLabel)) : undefined;
  const choices = choicesOf(funding, canDeposit, isOwner && !promiseUnread);
  const operation: Operation = choices.includes(chosen) ? chosen : (choices[0] ?? "deposit");
  const shown = review !== undefined && (review.kind === "evm" ? review.review.operation : review.funding.plan.operation) === operation ? review : undefined;
  const deposit = useDepositAmount(suggested, shown !== undefined || pendingTransfer || pendingBatch, operation === "deposit");
  const { amount } = deposit.pick;
  const title = funding === undefined ? "Fund or withdraw" : "Fund this project";

  const closeReview = () => {
    setReview(undefined);
    deposit.release();
  };
  const changed = (change: () => void) => {
    setArriving("");
    change();
    closeReview();
    onChanged?.();
  };
  const formatted = (value: bigint, decimals: number) => formatAssetAmount(value, { network: deployment.network, assetAddress: deployment.asset, assetDecimals: decimals });
  const [subject, projectMoved] = useStanding(runtime, { project, deployment, period }, active && !busy && !pendingTransfer && !pendingBatch, closeReview, onProjectMoved);
  const openReview = (reviewed: ActionReview, openedFree?: bigint): boolean => {
    const { free, decimals } = heldIn(reviewed);
    const answer = operation === "deposit" ? reviewFor(counted, free) : "ReviewOpens";
    const rose = openedFree !== undefined && free !== null && free > openedFree;
    if (answer === "ReviewOpens" && !rose) {
      reviews += 1;
      setOpened({ id: reviews, counted: counted?.free });
      openedFreeRef.current = free ?? undefined;
      setReview(reviewed);
      onChanged?.();
      return true;
    }
    closeReview();
    if (answer === "AlreadyHeld") setNotice(alreadyHeld(formatted(free ?? 0n, decimals)));
    else if (rose) setNotice(receivedSince(openedFree, free, deployment, decimals));
    onOutdated?.();
    return false;
  };
  const waitsForFinal = (message: string) => {
    closeReview();
    setArriving(message);
    onOutdated?.();
  };
  const settle = (outcome: Outcome, connection = wallet) => {
    setNotice(outcome.message);
    if (outcome.answer !== "FinalRead") return;
    if (outcome.message !== fundingMessages.approval) {
      deposit.finish(outcome.message);
      return onFinalized(outcome.settled, outcome.free, outcome.hash);
    }
    const approved = deposit.approve();
    if (connection === undefined || approved === undefined || !canDeposit) return;
    setChosen("deposit");
    reviews += 1;
    setApproval({ id: reviews, connection, amount: approved, free: openedFreeRef.current });
  };
  const reopened = useApprovedReview(
    runtime,
    waiting ? undefined : approval,
    (approved) => reviewStanding(subject, approved.connection, "deposit", approved.amount, pool, pledgeSupport, depositOnly ? publicFunding(active, true, "NoSavedRequest") : undefined),
    (answer, openedFree) => {
      if (answer.moved !== undefined) return projectMoved(answer.moved);
      if (answer.arriving !== undefined) return waitsForFinal(answer.arriving);
      if (deposit.approving()) openReview(answer.reviewed, openedFree);
    },
  );
  useRisenReview(runtime, opened, operation === "deposit" ? shown : undefined, waiting || busy ? undefined : counted?.free, (from, to, decimals) => {
    closeReview();
    setNotice(receivedSince(from, to, deployment, decimals));
    onOutdated?.();
  });
  const watched = (outcome: Outcome, connection: Connection) => {
    if (outcome.answer === "Refused" || outcome.answer === "ReadFailed") return setAutoError(outcome.message);
    setAutoError("");
    settle(outcome, connection);
  };
  const watch = (connection: Connection) => {
    runtime.runFork(watchSaved(connection, (outcome) => Effect.sync(() => watched(outcome, connection))));
  };
  const watchBatched = (connection: Connection) => {
    runtime.runFork(watchBatch(connection, (outcome) => Effect.sync(() => settle(outcome))));
  };
  const withdrawOnly = !canDeposit && !pendingTransfer && !pendingBatch;
  const connected = (connection: Connection) => {
    setWallet(connection);
    onWallet?.(connection);
    closeReview();
    if (depositOnly || connection.address.toLowerCase() !== deployment.owner.toLowerCase()) setChosen("deposit");
    watch(connection);
    if (pendingBatch) watchBatched(connection);
  };
  const connect = (id: number) => {
    setOffered(connectOffer);
    act(connectWallet(id, true, withdrawOnly), connected);
  };
  const monthTurned = () => operation === "deposit" && reviewFor(counted, null) !== "ReviewOpens";
  const askReview = () => {
    if (wallet === undefined) return;
    if (monthTurned()) return onOutdated?.();
    const asked = deposit.pick;
    void act(reviewStanding(subject, wallet, operation, asked.amount, pool, pledgeSupport, funding), (answer) => {
      if (answer.moved !== undefined) return projectMoved(answer.moved);
      if (answer.arriving !== undefined) return waitsForFinal(answer.arriving);
      if (openReview(answer.reviewed)) deposit.keep(asked);
    });
  };
  const usable = offers.filter((offer) => (solana ? offer.family === "solana" && offer.solanaFunding : offer.family === "evm"));
  const sharing = wallet === undefined && !busy && offered !== connectOffer && followed.status === "done" ? usable.find((offer) => offer.id === connectOffer) : undefined;

  if (family === undefined) return null;
  if (account === 0 && !depositOnly)
    return loginHref === undefined ? null : <SignInToFund title={title} network={deployment.network} loginHref={loginHref} />;

  const pending = pendingBatch || pendingTransfer ? (
    <SavedRequest batched={pendingBatch ? batched : undefined} transfer={transfer} savedLabel={savedLabel} sent={sayWhenSent} network={deployment.network} solana={solana} wallet={wallet} busy={busy} act={act} settle={settle} onCleared={() => setNotice(fundingMessages.cleared)} />
  ) : null;

  const failed = error || autoError || (reopened.status === "failed" && shown === undefined && approval?.id === reviews ? reopened.message : "");
  const step: DepositStep = shown?.kind === "evm" ? stepOf({ ...shown.review, batch: shown.batch }) : "send";

  return (
    <Card className="flex flex-col gap-4" aria-label={`${title} · ${network}`}>
      <VaultTitle title={titled ? title : undefined} network={deployment.network} />
      <ContractDetails vault={deployment.vault} token={deployment.asset} />
      <ActionNotices failed={failed} notice={notice} unreadable={unreadable.status === "done" && unreadable.value} busy={busy} onClear={() => act(clearUnreadableSaved(), () => setCleared((count) => count + 1))} />
      <ArrivingDeposit message={arriving} busy={busy || waiting} onCheck={askReview} />
      {sharing === undefined ? null : (
        <SharedWallet
          key={sharing.id}
          runtime={runtime}
          offer={sharing.id}
          withdrawOnly={withdrawOnly}
          onSettled={(connection) => {
            setOffered(sharing.id);
            if (connection !== undefined) connected(connection);
          }}
        />
      )}
      {funding === "OfferNothing" ? null : (
        <VaultWallet
          legend={pending ? "Reconnect to check this transaction" : "Choose a wallet"}
          family={solana ? "solana" : "evm"}
          address={wallet?.address}
          disabled={busy}
          wallets={usable.map((offer) => ({ id: String(offer.id), name: offer.name, icon: offer.icon }))}
          onConnect={(offer) => connect(Number(offer.id))}
        />
      )}
      {pending ??
        (wallet && funding !== "OfferNothing" ? (
          <>
            {choices.length === 0 ? null : (
              <TransferForm
                operation={operation}
                choices={choices}
                hint={depositOnly || funding !== undefined ? undefined : !isOwner ? "Only the vault owner's wallet can withdraw free funds." : promiseUnread ? fundingMessages.promiseUnread : undefined}
                suggested={operation === "deposit" ? suggested : undefined}
                pick={deposit.pick}
                busy={busy}
                waiting={waiting}
                onOperation={(next) => changed(() => setChosen(next))}
                onChoose={(next) => changed(() => deposit.choose(next))}
                onAmount={(next) => changed(() => deposit.type(next))}
                onReview={askReview}
              />
            )}
            {shown ? (
              <ReviewedAction
                review={shown}
                operation={operation}
                step={step}
                owner={deployment.owner}
                busy={busy}
                waiting={waiting}
                formatted={formatted}
                onSend={() => {
                  if (monthTurned()) {
                    closeReview();
                    return onOutdated?.();
                  }
                  deposit.send(step === "reset" || step === "approve");
                  act(sendAction(wallet, shown, amount, funding, operation === "deposit" && (step === "send" || step === "batch") ? onDepositSent : undefined, subject), (sent) => {
                    closeReview();
                    if (sent.rose && "moved" in sent) return projectMoved(sent.moved);
                    if (sent.rose && sent.arriving) return waitsForFinal(sent.message);
                    if (sent.rose) {
                      setNotice(sent.message);
                      return onOutdated?.();
                    }
                    setNotice(step === "batch" ? fundingMessages.waitingWallet : `Submitted ${sent.value}. ${fundingMessages.waitingWallet}`);
                    if (step === "batch") watchBatched(wallet);
                    else watch(wallet);
                  });
                }}
              />
            ) : null}
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setWallet(undefined);
                setOffered(connectOffer);
                onWallet?.(undefined);
                setArriving("");
                closeReview();
              }}
            >
              Choose another wallet
            </Button>
          </>
        ) : null)}
      {busy ? <Status presentation={{ tone: "Neutral", icon: "Spinner", label: "Waiting for wallet or chain response…" }} /> : null}
    </Card>
  );
}

type TransferFormProps = {
  operation: Operation;
  choices: readonly Operation[];
  hint?: string;
  suggested?: ReadonlyArray<SuggestedAmount>;
  pick: DepositPick;
  busy: boolean;
  waiting: boolean;
  onOperation: (operation: Operation) => void;
  onChoose: (label: string | undefined) => void;
  onAmount: (amount: string) => void;
  onReview: () => void;
};

function TransferForm({ operation, choices, hint, suggested, pick, busy, waiting, onOperation, onChoose, onAmount, onReview }: TransferFormProps) {
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!waiting) onReview();
      }}
    >
      {choices.length === 1 && operation === "deposit" ? (
        hint === undefined ? null : <p className="text-sm text-muted-foreground">{hint}</p>
      ) : (
        <RadioGroup
          legend="Action"
          value={operation}
          disabled={busy}
          hint={hint}
          options={choices.map((choice) => ({ value: choice, label: choice === "deposit" ? "Deposit tokens" : "Withdraw free funds" }))}
          onValueChange={(value) => onOperation(value === "withdraw" ? "withdraw" : "deposit")}
        />
      )}
      <DepositAmount suggested={suggested} chosen={pick.label} amount={pick.amount} disabled={busy} onChoose={onChoose} onAmount={onAmount} />
      {waiting ? <Status presentation={{ tone: "Neutral", icon: "Clock", label: "The vault's balance is being read. You can review once it is." }} /> : null}
      <Button type="submit" variant="secondary" loading={busy} disabled={waiting || pick.amount.trim() === ""}>
        Review {operation === "deposit" ? "deposit" : "withdrawal"}
      </Button>
    </form>
  );
}

function VaultTitle({ title, network }: { title: string | undefined; network: string }) {
  if (title === undefined) return <NetworkName network={network} />;
  return (
    <CardTitle className="flex items-center gap-2">
      {title} <NetworkName network={network} />
    </CardTitle>
  );
}

function heldIn(review: ActionReview): { readonly free: bigint | null; readonly decimals: number } {
  if (review.kind === "evm") return { free: review.review.freeBalance, decimals: review.review.decimals };
  const { freeBalance, decimals } = review.funding.plan;
  return { free: freeBalance === null ? null : BigInt(freeBalance), decimals };
}

type ReviewedActionProps = {
  review: ActionReview;
  operation: Operation;
  step: DepositStep;
  owner: string;
  busy: boolean;
  waiting: boolean;
  formatted: (value: bigint, decimals: number) => string;
  onSend: () => void;
};

function ReviewedAction({ review, operation, step, owner, busy, waiting, formatted, onSend }: ReviewedActionProps) {
  return (
    <section aria-label="Review vault action" className="flex flex-col gap-3">
      <ReviewFacts review={review} operation={operation} formatted={formatted} />
      <p className="text-sm text-foreground">
        {operation === "deposit"
          ? "This deposit joins the project's free funds. Only the vault owner can award them, or withdraw them less a 2% withdrawal fee to the refund destination below. Depositors have no refund right."
          : "Reserved awards cannot be withdrawn. Funds go only to the refund destination below."}
      </p>
      <Address value={owner} label="Refund destination" />
      {step === "reset" ? <p className="text-sm text-muted-foreground">{resetNote}</p> : null}
      <Button loading={busy} disabled={waiting} onClick={onSend}>
        {signLabel(step, operation)}
      </Button>
    </section>
  );
}

function ReviewFacts({ review, operation, formatted }: { review: ActionReview; operation: Operation; formatted: (value: bigint, decimals: number) => string }) {
  const facts =
    review.kind === "evm"
      ? { free: review.review.freeBalance as bigint | null, gross: review.review.gross, fee: review.review.fee, net: review.review.net, decimals: review.review.decimals, networkFee: undefined }
      : {
          free: review.funding.plan.freeBalance === null ? null : BigInt(review.funding.plan.freeBalance),
          gross: BigInt(review.funding.plan.gross),
          fee: BigInt(review.funding.plan.fee),
          net: BigInt(review.funding.plan.net),
          decimals: review.funding.plan.decimals,
          networkFee: BigInt(review.funding.plan.networkFeeLamports),
        };
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["Current free balance", facts.free === null ? "Unavailable" : formatted(facts.free, facts.decimals)],
    ...(facts.networkFee === undefined ? [] : [["Estimated network fee", `${formatBaseUnits({ value: facts.networkFee, decimals: 9 })} SOL, plus any token-account rent`] as const]),
    ["Amount", formatted(facts.gross, facts.decimals)],
    ["Fee", formatted(facts.fee, facts.decimals)],
    [operation === "deposit" ? "Added to free funds" : "Returned to owner", formatted(facts.net, facts.decimals)],
  ];
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function PendingCheckPanel({
  action,
  sent,
  hash,
  network,
  solana,
  canCheck,
  busy,
  unclear,
  entered,
  onCheck,
  onEnterHash,
  onConfirmUnsent,
}: {
  action: string;
  sent: boolean;
  hash: string;
  network: string;
  solana: boolean;
  canCheck: boolean;
  busy: boolean;
  unclear: boolean;
  entered: boolean;
  onCheck: () => void;
  onEnterHash: (candidate: string) => void;
  onConfirmUnsent: () => void;
}) {
  return (
    <PendingCheck
      action={action}
      status={sent && hash !== "" ? sentStatus(action) : undefined}
      hash={hash}
      explorerUrl={transactionUrl(network, hash || undefined)}
      solana={solana}
      canCheck={canCheck}
      busy={busy}
      onCheck={onCheck}
      onEnterHash={hash === "" || entered ? onEnterHash : undefined}
      onConfirmUnsent={unclear && hash === "" ? onConfirmUnsent : undefined}
    />
  );
}

function BatchPending({
  batch,
  sent,
  network,
  canCheck,
  busy,
  onLookup,
  onObserve,
  onRecover,
}: {
  batch: Batch;
  sent: boolean;
  network: string;
  canCheck: boolean;
  busy: boolean;
  onLookup: () => void;
  onObserve: () => void;
  onRecover: (candidate: string) => void;
}) {
  return (
    <PendingCheck
      action="Deposit"
      status={sent && (batch.phase === "WalletReference" || batch.phase === "HashKnown") ? sentStatus("Deposit") : undefined}
      hash={batch.transaction}
      explorerUrl={transactionUrl(network, batch.transaction || undefined)}
      canCheck={canCheck}
      busy={busy}
      onCheck={batch.phase === "WalletReference" ? onLookup : onObserve}
      onEnterHash={batch.phase === "Uncertain" || (batch.phase === "HashKnown" && batch.evidence === "ChainFinalMissingEvent") ? onRecover : undefined}
    />
  );
}
