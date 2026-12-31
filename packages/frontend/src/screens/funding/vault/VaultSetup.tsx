// spec/frontend/ownerVault.md, "A deposit asks the wallet only while the vault holds no more than its review showed"; spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"; spec/frontend/ownerVault.md, "A timer asks only for a wallet-returned hash the owner is not editing"; spec/frontend/provisionalVault.md, "Reviewed identity and current chain evidence govern the form"; spec/frontend/provisionalVault.md, "Registration polling leaves an open wallet prompt and last verified form alone on unavailable reads"; spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"; spec/frontend/provisionalVault.md, "Included deposits are received pending finality only when there is an exact deposit event"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { Address, Alert, Button, Card, CardTitle, Disclosure, Field, Input, Label, Select, Skeleton, Status, Switch, WalletChooser, type WalletOption } from "@repo/ui";
import { Effect } from "effect";
import { Eye } from "lucide-react";
import { type ReactNode, useId, useRef, useState, useSyncExternalStore } from "react";
import { type SetupControl, setupShows } from "../../../../gen/frontend__ownerVault.ts";
import { useMachine as useVault } from "../../../../gen/frontend__ownerVault.react.ts";
import { formatAssetAmount, formatRewardCapDisplay, knownAssetSymbol, networkLabel } from "../../../kernels/assetText.ts";
import { transactionUrl } from "../../../kernels/explorers.ts";
import { publicIdentityNotice } from "../../../wallets/core/registration.vibe";
import { depositVerified, provisionalMessages, provisionalReceived, stepOf } from "../../../wallets/owner/provisionalVault.vibe";
import {
  asksForReload,
  askRegistrationSoon,
  checkProvisional,
  checkRegistration,
  claimFor,
  clearProvisionalUnsent,
  clearUnreadableCreation,
  confirmCreationUnsent,
  confirmSetupWallet,
  connectProvisionalOwner,
  connectSetupWallet,
  createVault,
  creationNotKept,
  depositProvisional,
  type EvmConnection,
  enterCreationHash,
  familyOfNetwork,
  includedMessage,
  loadSetup,
  openProvisional,
  ownerClaims,
  type ProvisionalChecked,
  type ProvisionalDeployment,
  provisionalDeploymentOf,
  type Registration,
  recoverProvisionalHash,
  provisionalFree,
  registerExisting,
  reviewCreation,
  reviewProvisionalDeposit,
  type ReviewedCreation,
  savedAddressReplaced,
  type SetupConnection,
  type SetupOptions,
  type SetupPurpose,
  type SetupRuntime,
  type SetupServices,
  savedCreation,
  savedProvisional,
  setupEditing,
  setupMessages,
  setupRuntime,
  setupTabHidden,
  type TransferReview,
  unreadableCreation,
  type WalletOffer,
  watchProvisional,
  watchRegistration,
  watchSetupOffers,
} from "../../../wallets/owner/vaultSetup.vibe";
import { ContractDetails } from "./ContractDetails.tsx";
import { guardedSend } from "../../../wallets/owner/evmVault.vibe";
import { receivedSince } from "../../../wallets/owner/sendGuard.ts";
import { alreadyHeld, type CountedFrom, reviewFor } from "./countedDeposit.ts";
import { DepositAmount, type SuggestedAmount, useDepositAmount } from "./DepositAmount.tsx";
import { run, useSettled, useTabHidden } from "./hooks.ts";
import { pageHidden } from "./pageVisibility.ts";
import { PendingCheck } from "./PendingCheck.tsx";
import type { FundingProject } from "./project.schema.ts";
import { ArrivingDeposit, NetworkName, resetNote, sentStatus, signLabel } from "./VaultActions.tsx";
import { VaultWallet } from "./VaultWallet.tsx";

export type CreationSummary = {
  readonly network: string;
  readonly owner: string;
  readonly asset: string;
  readonly capDisplay: string;
  readonly automatic: boolean;
  readonly networkFeeLamports?: string;
};

export type VaultSetupProps = {
  purpose: SetupPurpose;
  read: "loading" | "signIn" | "ready";
  loginHref: string;
  networks: readonly string[];
  network: string;
  wallets: readonly WalletOption[];
  address?: string;
  claimed: boolean;
  replacing?: string;
  recoverable: boolean;
  automatic: boolean;
  capDisplay: string;
  summary?: CreationSummary;
  existing?: boolean;
  pending?: { readonly hash: string; readonly unclear: boolean; readonly entered?: boolean };
  unreadable?: boolean;
  funding?: ReactNode;
  error?: string;
  outdated?: boolean;
  notice?: string;
  busy?: boolean;
  working?: "confirm" | "review";
  onNetwork: (network: string) => void;
  onConnect: (wallet: WalletOption) => void;
  onChooseAnother: () => void;
  onConfirm: () => void;
  onAutomatic: (automatic: boolean) => void;
  onReview: () => void;
  onRecover: () => void;
  onCreate: () => void;
  onChangeReview: () => void;
  onRegisterExisting: (hash: string) => void;
  onCheck: () => void;
  onEnterHash: (hash: string) => void;
  onConfirmUnsent: () => void;
  onClearUnreadable: () => void;
  onReload: () => void;
};

function Summary({ purpose, summary }: { purpose: SetupPurpose; summary: CreationSummary }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      <dt className="text-muted-foreground">Network</dt>
      <dd className="text-foreground">{networkLabel(summary.network)}</dd>
      <dt className="text-muted-foreground">Your wallet</dt>
      <dd className="break-all font-mono text-foreground">{summary.owner}</dd>
      <dt className="text-muted-foreground">Reward token</dt>
      <dd className="break-all font-mono text-foreground">{summary.asset}</dd>
      {purpose === "security-bounty" ? (
        <>
          <dt className="text-muted-foreground">Payment policy</dt>
          <dd className="text-foreground">Security bounty: 75% researcher, 25% Slop</dd>
        </>
      ) : (
        <>
          <dt className="text-muted-foreground">Monthly amount</dt>
          <dd className="text-foreground">{summary.capDisplay}</dd>
          <dt className="text-muted-foreground">Automatic payment</dt>
          <dd className="text-foreground">{summary.automatic ? "On" : "Off"}</dd>
        </>
      )}
      {summary.networkFeeLamports === undefined ? null : (
        <>
          <dt className="text-muted-foreground">Estimated network fee</dt>
          <dd className="text-foreground">{formatBaseUnits({ value: BigInt(summary.networkFeeLamports), decimals: 9 })} SOL</dd>
        </>
      )}
    </dl>
  );
}

export function VaultSetup(props: VaultSetupProps) {
  const { purpose, read, loginHref, networks, network, wallets, address, claimed, replacing, recoverable, automatic, capDisplay, summary, existing = false, pending, unreadable = false, funding, error, outdated = false, notice, busy = false, working } = props;
  const bounty = purpose === "security-bounty";
  const automaticId = useId();
  const [entered, setEntered] = useState<{ readonly review: string; readonly hash: string }>({ review: "", hash: "" });
  const reviewKey = summary === undefined ? "" : `${summary.network}:${summary.owner}:${summary.asset}:${summary.capDisplay}:${summary.automatic}`;
  const hash = entered.review === reviewKey ? entered.hash : "";
  const setHash = (next: string) => setEntered({ review: reviewKey, hash: next });
  const shows = (control: SetupControl) => setupShows(control, address !== undefined, claimed);
  const solana = familyOfNetwork(network) === "solana";
  const reload = (
    <Button variant="outline" size="sm" className="self-start" disabled={busy} onClick={props.onReload}>
      Reload setup options
    </Button>
  );
  const payment = (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <Switch id={automaticId} checked={automatic} disabled={busy} onCheckedChange={props.onAutomatic} />
        <Label htmlFor={automaticId}>Automatic monthly payment</Label>
      </div>
      <p className="text-sm text-muted-foreground">Contributors are paid from the vault each month. Your wallet is never charged.</p>
    </div>
  );
  return (
    <section aria-label={bounty ? "Set up bounty vault" : "Set up project vault"} className="flex flex-col gap-4">
      <h3 className="text-lg font-semibold text-foreground">{bounty ? "Set up your bounty vault" : claimed || summary !== undefined || pending !== undefined ? "Create the vault" : "Connect your wallet"}</h3>
      <p className="text-sm text-muted-foreground">Your wallet creates and owns the vault.</p>
      {read === "signIn" ? (
        <p className="text-sm text-foreground">
          <a href={loginHref} className="text-primary underline underline-offset-4 hover:decoration-2">
            Sign in with GitHub
          </a>{" "}
          to set up the vault.
        </p>
      ) : null}
      {read === "loading" && !error ? <Skeleton shape="form" label="Loading setup options" /> : null}
      {error ? (
        <Alert variant="destructive" action={outdated ? reload : undefined}>
          {error}
        </Alert>
      ) : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}
      {unreadable ? (
        <Button variant="secondary" className="self-start" disabled={busy} onClick={props.onClearUnreadable}>
          I checked wallet activity; clear the unreadable saved request
        </Button>
      ) : null}
      {pending ? (
        <>
          {summary ? <Summary purpose={purpose} summary={summary} /> : null}
          <PendingCheck
            action="Vault creation"
            status="Pending · don't resend"
            hash={pending.hash}
            solana={solana}
            explorerUrl={transactionUrl(network, pending.hash || undefined)}
            canCheck
            busy={busy}
            onCheck={props.onCheck}
            onEnterHash={pending.hash === "" || pending.entered ? props.onEnterHash : undefined}
            onConfirmUnsent={pending.unclear ? props.onConfirmUnsent : undefined}
          />
          {funding}
        </>
      ) : summary ? (
        <>
          <Summary purpose={purpose} summary={summary} />
          {existing ? (
            <>
              <Field label={`Creation transaction ${solana ? "signature" : "hash"}`} className="max-w-160">
                <Input spellCheck={false} autoComplete="off" value={hash} disabled={busy} onChange={(event) => setHash(event.target.value)} />
              </Field>
              <Button className="self-start" disabled={busy || hash.trim() === ""} loading={busy} onClick={() => props.onRegisterExisting(hash)}>
                Check vault registration
              </Button>
            </>
          ) : (
            <Button className="self-start" loading={busy} onClick={props.onCreate}>
              Create vault in wallet
            </Button>
          )}
          <Button variant="secondary" className="self-start" disabled={busy} onClick={props.onChangeReview}>
            Change review
          </Button>
        </>
      ) : read === "ready" ? (
        networks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Vault creation is not available on this network yet.</p>
        ) : (
          <>
            {networks.length === 1 ? (
              <NetworkName network={network} />
            ) : (
              <Field label="Network" className="max-w-80">
                <Select value={network} disabled={busy} onChange={(event) => props.onNetwork(event.target.value)}>
                  {networks.map((choice) => (
                    <option key={choice} value={choice}>
                      {networkLabel(choice)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <WalletChooser
              legend="Choose a wallet"
              family={solana ? "solana" : "evm"}
              address={address}
              wallets={wallets}
              disabled={busy || unreadable}
              onConnect={props.onConnect}
            />
            {address ? (
              <Button variant="ghost" className="self-start" disabled={busy} onClick={props.onChooseAnother}>
                Choose another wallet
              </Button>
            ) : null}
            {shows("ConfirmControl") ? (
              <>
                {replacing ? (
                  <dl className="flex flex-col gap-2">
                    <dt className="text-sm text-muted-foreground">Saved {networkLabel(network)} address this wallet replaces</dt>
                    <dd>
                      <Address value={replacing} label="Saved address" />
                    </dd>
                  </dl>
                ) : null}
                <p className="flex items-start gap-2 text-sm text-foreground">
                  <Eye aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>
                    <strong>{publicIdentityNotice}</strong>
                    {replacing ? " The earlier address stays public. Choose automatic payouts separately for the new address." : null} One signature confirms it for {networkLabel(network)}. Signing moves no funds.
                  </span>
                </p>
                <Button className="self-start" disabled={(busy && working !== "confirm") || unreadable} loading={working === "confirm"} onClick={props.onConfirm}>
                  Confirm this wallet
                </Button>
              </>
            ) : null}
            {shows("CreateControl") ? (
              <>
                {bounty || !shows("AutomaticControl") ? null : (
                  <>
                    {payment}
                    <p className="text-sm text-muted-foreground">Monthly amount: {capDisplay}. You can change this later.</p>
                  </>
                )}
                <Button className="self-start" disabled={(busy && working !== "review") || unreadable} loading={working === "review"} onClick={props.onReview}>
                  Create vault
                </Button>
              </>
            ) : null}
          </>
        )
      ) : null}
      {pending || summary || read === "signIn" ? null : (
        <Disclosure summary="Having trouble?">
          <div className="flex flex-col gap-4">
            {!shows("RecoverControl") || networks.length === 0 ? null : recoverable ? (
              <div className="flex flex-col gap-2">
                <p>
                  Already created this vault? Recover it without reconnecting your confirmed wallet.
                  {bounty ? null : " Use the automatic monthly payment setting selected at creation."}
                </p>
                {bounty ? null : payment}
                <Button variant="secondary" className="self-start" disabled={busy || unreadable} onClick={props.onRecover}>
                  Recover existing vault
                </Button>
              </div>
            ) : (
              <p>Already created this vault? Connect the wallet that owns it and confirm it here first.</p>
            )}
            {outdated ? null : reload}
          </div>
        </Disclosure>
      )}
    </section>
  );
}

interface Offers {
  seen: ReadonlyArray<WalletOffer>;
  readonly subscribe: (notify: () => void) => () => void;
}

const offerStores = new WeakMap<SetupRuntime, Offers>();

function useSetupOffers(runtime: SetupRuntime): ReadonlyArray<WalletOffer> {
  const store =
    offerStores.get(runtime) ??
    (() => {
      const listeners = new Set<() => void>();
      let stop: (() => void) | undefined;
      const made: Offers = {
        seen: [],
        subscribe: (notify) => {
          listeners.add(notify);
          if (!stop) {
            const fiber = runtime.runFork(
              watchSetupOffers((offers) =>
                Effect.sync(() => {
                  made.seen = offers;
                  for (const listener of listeners) listener();
                }),
              ),
            );
            stop = () => fiber.interruptUnsafe();
          }
          return () => {
            listeners.delete(notify);
            if (listeners.size === 0) {
              stop?.();
              stop = undefined;
            }
          };
        },
      };
      offerStores.set(runtime, made);
      return made;
    })();
  return useSyncExternalStore(store.subscribe, () => store.seen, () => store.seen);
}

const depositTitle = "Fund this project";

export type ProvisionalDepositProps = {
  deployment: ProvisionalDeployment;
  wallets: readonly WalletOption[];
  address?: string;
  suggested?: ReadonlyArray<SuggestedAmount>;
  suggestion?: string;
  amount: string;
  review?: TransferReview;
  pending?: { readonly action: string; readonly hash: string; readonly sent: boolean };
  error?: string;
  notice?: string;
  arriving?: string;
  busy?: boolean;
  onConnect: (wallet: WalletOption) => void;
  onChooseAnother: () => void;
  onSuggestion?: (label: string | undefined) => void;
  onAmount: (amount: string) => void;
  onReview: () => void;
  onDeposit: () => void;
  onCheck: () => void;
  onEnterHash: (candidate: string) => void;
  onConfirmUnsent?: () => void;
};

export function ProvisionalDeposit({ deployment, wallets, address, suggested, suggestion, amount, review, pending, error, notice, arriving = "", busy = false, onConnect, onChooseAnother, onSuggestion, onAmount, onReview, onDeposit, onCheck, onEnterHash, onConfirmUnsent }: ProvisionalDepositProps) {
  const formatted = (value: bigint) => formatAssetAmount(value, { network: deployment.network, assetAddress: deployment.asset, assetDecimals: review?.decimals ?? 0 });
  const step = review === undefined ? "send" : stepOf(review);
  const rows: ReadonlyArray<readonly [string, string]> = review
    ? [
        ["Current free balance", formatted(review.freeBalance)],
        ["Amount", formatted(review.gross)],
        ["Fee", formatted(review.fee)],
        ["Added to free funds", formatted(review.net)],
      ]
    : [];
  return (
    <Card className="flex flex-col gap-4" aria-label={`${depositTitle} · ${networkLabel(deployment.network)}`}>
      <CardTitle className="flex items-center gap-2">
        {depositTitle} <NetworkName network={deployment.network} />
      </CardTitle>
      <ContractDetails vault={deployment.vault} token={deployment.asset} />
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}
      <ArrivingDeposit message={address === undefined || pending ? "" : arriving} busy={busy} onCheck={onReview} />
      <VaultWallet legend={pending ? "Reconnect to check this transaction" : "Choose a wallet"} family="evm" address={address} disabled={busy} wallets={wallets} onConnect={onConnect} />
      {pending ? (
        <PendingCheck
          action={pending.action}
          status={pending.sent ? sentStatus(pending.action) : undefined}
          hash={pending.hash}
          explorerUrl={transactionUrl(deployment.network, pending.hash || undefined)}
          canCheck={address !== undefined}
          busy={busy}
          onCheck={onCheck}
          onEnterHash={pending.sent ? undefined : onEnterHash}
          onConfirmUnsent={!pending.sent && pending.hash === "" ? onConfirmUnsent : undefined}
        />
      ) : address ? (
        <>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              onReview();
            }}
          >
            <DepositAmount suggested={suggested} chosen={suggestion} amount={amount} disabled={busy} onChoose={onSuggestion} onAmount={onAmount} />
            <Button type="submit" variant="secondary" loading={busy} disabled={amount.trim() === ""}>
              Review deposit
            </Button>
          </form>
          {review ? (
            <section aria-label="Review vault action" className="flex flex-col gap-3">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                {rows.map(([term, value]) => (
                  <div key={term} className="contents">
                    <dt className="text-muted-foreground">{term}</dt>
                    <dd className="text-foreground tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm text-foreground">This deposit joins the project's free funds. Only the vault owner can award them, or withdraw them less a 2% withdrawal fee to the refund destination below. Depositors have no refund right.</p>
              <Address value={deployment.owner} label="Refund destination" />
              {step === "reset" ? <p className="text-sm text-muted-foreground">{resetNote}</p> : null}
              <Button className="self-start" loading={busy} onClick={onDeposit}>
                {signLabel(step, "deposit")}
              </Button>
            </section>
          ) : null}
          <Button variant="ghost" className="self-start" disabled={busy} onClick={onChooseAnother}>
            Choose another wallet
          </Button>
        </>
      ) : null}
      {busy ? <Status presentation={{ tone: "Neutral", icon: "Spinner", label: "Waiting for wallet or chain response…" }} /> : null}
    </Card>
  );
}

type OwnerProvisionalDepositProps = {
  runtime: SetupRuntime;
  deployment: ProvisionalDeployment;
  offers: ReadonlyArray<WalletOffer>;
  connected?: EvmConnection;
  suggested?: ReadonlyArray<SuggestedAmount>;
  counted?: CountedFrom;
  onBusy: (busy: boolean) => void;
  onOutdated?: () => void;
  onDepositFinal?: (vault: SettledVault, free?: bigint) => void;
  onFinalized: () => void;
};

function OwnerProvisionalDeposit({ runtime, deployment, offers, connected, suggested, counted, onBusy, onOutdated, onDepositFinal, onFinalized }: OwnerProvisionalDepositProps) {
  const opened = useSettled(runtime, `provisional:${deployment.vault}:${deployment.deploymentTransaction}`, () => openProvisional(deployment));
  const [reads, setReads] = useState(0);
  const saved = useSettled(runtime, `provisional-saved:${deployment.vault}:${opened.status}:${reads}`, () => savedProvisional());
  const [wallet, setWallet] = useState<EvmConnection | undefined>(connected);
  const [review, setReview] = useState<TransferReview>();
  const plan = saved.status === "done" ? saved.value : undefined;
  const deposit = useDepositAmount(suggested, review !== undefined || plan !== undefined);
  const { amount } = deposit.pick;
  const [busy, setBusy] = useState(false);
  const runningRef = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [arriving, setArriving] = useState("");
  const network = networkLabel(deployment.network);
  const closeReview = () => {
    setArriving("");
    setReview(undefined);
    deposit.release();
  };
  const openedFreeRef = useRef<bigint>(undefined);
  const openReview = (reviewed: TransferReview, openedFree?: bigint): boolean => {
    const answer = reviewFor(counted, reviewed.freeBalance);
    const rose = openedFree !== undefined && reviewed.freeBalance > openedFree;
    if (answer === "ReviewOpens" && !rose) {
      openedFreeRef.current = reviewed.freeBalance;
      setReview(reviewed);
      return true;
    }
    closeReview();
    if (answer === "AlreadyHeld") setNotice(alreadyHeld(formatAssetAmount(reviewed.freeBalance, { network: deployment.network, assetAddress: deployment.asset, assetDecimals: reviewed.decimals })));
    else if (rose) setNotice(receivedSince(openedFree, reviewed.freeBalance, deployment, reviewed.decimals));
    onOutdated?.();
    return false;
  };
  const waitsForFinal = (message: string) => {
    closeReview();
    setArriving(message);
    onOutdated?.();
  };
  const settle = (checked: ProvisionalChecked, connection = wallet) => {
    setReads((count) => count + 1);
    const view = checked.state.view;
    if (checked.approval && checked.state.approval === "ApprovalConfirmed") {
      setNotice(provisionalMessages.approved);
      const approved = deposit.approve();
      if (connection === undefined || approved === undefined) return;
      void run(runtime, guardedSend(reviewProvisionalDeposit(connection, approved))).then((done) => {
        if (!done.ok) return;
        if (done.value.rose) return waitsForFinal(done.value.message);
        if (deposit.approving()) openReview(done.value.value, openedFreeRef.current);
      });
      return;
    }
    if (view === "Received") setNotice(provisionalReceived(network, checked.hash));
    else if (view === "DepositVerified") {
      setNotice(depositVerified(checked.hash));
      deposit.finish(checked.hash);
      onDepositFinal?.(deployment);
      if (connection !== undefined) void run(runtime, provisionalFree(connection)).then((done) => done.ok && onDepositFinal?.(deployment, done.value));
      onFinalized();
    } else if (view === "NoVault") setNotice(provisionalMessages.noVault);
    else if (view === "DepositFailed") setNotice(provisionalMessages.depositFailed);
    else if (view === "Waiting") setNotice(provisionalMessages.waiting);
  };
  const act = <A, E>(work: Effect.Effect<A, E, SetupServices>, then?: (value: A) => void): void => {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    setNotice("");
    setArriving("");
    void run(runtime, work).then((done) => {
      runningRef.current = false;
      setBusy(false);
      onBusy(false);
      setReads((count) => count + 1);
      if (done.ok) then?.(done.value);
      else setError(done.message);
    });
  };
  const monthTurned = () => reviewFor(counted, null) !== "ReviewOpens";
  const watchKey = wallet && plan?.sent && !busy ? `provisional-watch:${plan.action}:${plan.hash}` : "provisional-watch:idle";
  useSettled(runtime, watchKey, () => (watchKey === "provisional-watch:idle" || wallet === undefined ? Effect.void : Effect.asVoid(watchProvisional(wallet, pageHidden, (checked) => Effect.sync(() => settle(checked, wallet))))));
  return (
    <ProvisionalDeposit
      deployment={deployment}
      wallets={offers.filter((offer) => offer.family === "evm").map((offer) => ({ id: String(offer.id), name: offer.name, icon: offer.icon }))}
      address={wallet?.address}
      suggested={suggested}
      suggestion={deposit.pick.label}
      amount={amount}
      review={review}
      pending={plan}
      error={error || (opened.status === "failed" ? opened.message : "")}
      notice={notice}
      arriving={arriving}
      busy={busy}
      onConnect={(offer) =>
        act(connectProvisionalOwner(Number(offer.id)), (connection) => {
          setWallet(connection);
          closeReview();
        })
      }
      onChooseAnother={() => {
        setWallet(undefined);
        closeReview();
      }}
      onSuggestion={(label) => {
        deposit.choose(label);
        closeReview();
      }}
      onAmount={(next) => {
        deposit.type(next);
        closeReview();
      }}
      onReview={() => {
        if (wallet === undefined) return;
        if (monthTurned()) return onOutdated?.();
        act(guardedSend(reviewProvisionalDeposit(wallet, amount)), (answer) => {
          if (answer.rose) return waitsForFinal(answer.message);
          if (openReview(answer.value)) deposit.keep(deposit.pick);
        });
      }}
      onDeposit={() => {
        if (wallet === undefined || review === undefined) return;
        if (monthTurned()) {
          closeReview();
          return onOutdated?.();
        }
        deposit.send(stepOf(review) === "reset" || stepOf(review) === "approve");
        act(depositProvisional(wallet, amount, review.freeBalance), (sent) => {
          closeReview();
          if (sent.rose && sent.arriving) return waitsForFinal(sent.message);
          if (sent.rose) {
            setNotice(sent.message);
            return onOutdated?.();
          }
          setNotice(provisionalMessages.waiting);
        });
      }}
      onCheck={() => wallet && act(checkProvisional(wallet), (checked) => settle(checked, wallet))}
      onEnterHash={(candidate) => wallet && act(recoverProvisionalHash(wallet, candidate), (checked) => settle(checked, wallet))}
      onConfirmUnsent={wallet === undefined ? undefined : () => act(clearProvisionalUnsent(wallet), () => setNotice(setupMessages.cleared))}
    />
  );
}

export type SettledVault = { readonly network: string; readonly vault: string };

const live = new Set(["Awaiting", "Sent", "Unclear"]);

export type OwnerVaultSetupProps = {
  project: FundingProject;
  purpose?: SetupPurpose;
  account: number;
  githubId: string;
  loginHref: string;
  suggested?: ReadonlyArray<SuggestedAmount>;
  counted?: CountedFrom;
  onOutdated?: () => void;
  onRegistered: (notice: string | undefined) => void;
  onDepositFinal?: (vault: SettledVault, free?: bigint) => void;
  onConnected?: (offer: number) => void;
  onConfirmed?: () => void;
};

export function OwnerVaultSetup({ project, purpose = "ordinary", account, githubId, loginHref, suggested, counted, onOutdated, onRegistered, onDepositFinal, onConnected, onConfirmed }: OwnerVaultSetupProps) {
  const reward = project.reward;
  const runtime = setupRuntime({ projectId: project.id, purpose, rewardAsset: reward.asset?.address, rewardDecimals: reward.asset?.decimals, monthlyCapMinor: reward.monthlyCapMinor ?? "0", monthlyCapDisplay: reward.monthlyCapDisplay ?? "" });
  const vault = useVault(runtime);
  const offers = useSetupOffers(runtime);
  useTabHidden(runtime, setupTabHidden);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const runningRef = useRef(false);
  const [working, setWorking] = useState<VaultSetupProps["working"]>();
  const [confirmation, setConfirmation] = useState<{ readonly loaded: SetupOptions; readonly options: SetupOptions }>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [chosen, setChosen] = useState<string>();
  const [automatic, setAutomatic] = useState(true);
  const [wallet, setWallet] = useState<SetupConnection>();
  const [review, setReview] = useState<ReviewedCreation>();
  const [provisional, setProvisional] = useState<ProvisionalDeployment>();
  const shownProvisionalRef = useRef<ProvisionalDeployment | undefined>(undefined);
  const fundingBusyRef = useRef(false);
  const [cleared, setCleared] = useState(0);
  const load = useSettled(runtime, `setup:${account}:${reload}`, () => loadSetup(account, githubId));
  const unreadable = useSettled(runtime, `unreadable-creation:${cleared}`, () => unreadableCreation());
  const flow = vault.state?.creation;
  const saved = useSettled(runtime, `saved-creation:${flow?.slot.identity ?? ""}`, () => savedCreation());
  const act = <A, E>(work: Effect.Effect<A, E, SetupServices>, then?: (value: A) => void, pressed?: VaultSetupProps["working"]): void => {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setWorking(pressed);
    setError("");
    setNotice("");
    void run(runtime, work).then((done) => {
      runningRef.current = false;
      setBusy(false);
      setWorking(undefined);
      if (done.ok) then?.(done.value);
      else setError(done.message);
    });
  };
  const registration = (shown: Registration | undefined, ownerAsked: boolean, network: string) => {
    if (shown === undefined) return;
    if (shown.kind === "registered") {
      setReview(undefined);
      onRegistered(shown.notice);
      return;
    }
    const included = provisionalDeploymentOf(shown.provisional, plan, hash);
    const before = shownProvisionalRef.current;
    if (before && !included) setNotice(setupMessages.dropped);
    else if (included && (!before || ownerAsked)) setNotice(includedMessage(networkLabel(network)));
    else if (ownerAsked) setNotice(setupMessages.notFinal);
    shownProvisionalRef.current = included;
    setProvisional(included);
  };
  const pending = flow !== undefined && live.has(flow.phase) && flow.slotOwner === account;
  const plan = saved.status === "done" ? saved.value : undefined;
  const hash = flow === undefined ? "" : flow.slot.hash || flow.slot.candidate;
  const watchKey = pending && plan !== undefined && flow?.phase === "Sent" && flow.slot.hash !== "" && !busy ? `watch:${flow.slot.identity}:${flow.slot.hash}` : "watch:idle";
  useSettled(runtime, watchKey, () => (watchKey === "watch:idle" ? Effect.void : watchRegistration(true, (shown) => Effect.sync(() => registration(shown, false, plan?.network ?? "")))));
  const loaded = load.status === "done" && load.value.kind === "ready" ? load.value.options : undefined;
  const options = loaded && (confirmation?.loaded === loaded ? confirmation.options : loaded);
  const network = plan?.network ?? chosen ?? options?.networks[0] ?? "";
  const family = familyOfNetwork(network);
  const claim = options !== undefined && wallet !== undefined ? claimFor(options, network, wallet.address) : undefined;
  const confirmed = options === undefined ? [] : ownerClaims(options, network);
  const shownReview = review?.review;
  const summary = pending
    ? plan && { network: plan.network, owner: plan.owner, asset: plan.asset, capDisplay: plan.capDisplay, automatic: plan.automatic }
    : shownReview && {
        network: shownReview.network,
        owner: shownReview.owner,
        asset: knownAssetSymbol({ network: shownReview.network, assetAddress: shownReview.asset, assetDecimals: shownReview.family === "solana" ? shownReview.decimals : (reward.asset?.decimals ?? 0) }) ?? shownReview.asset,
        capDisplay: shownReview.capDisplay,
        automatic: shownReview.automatic,
        networkFeeLamports: shownReview.family === "solana" && shownReview.transaction ? shownReview.transaction.networkFeeLamports : undefined,
      };
  const reset = () => {
    setWallet(undefined);
    setReview(undefined);
  };
  return (
    <VaultSetup
      purpose={purpose}
      read={load.status === "done" ? load.value.kind : "loading"}
      loginHref={loginHref}
      networks={options?.networks ?? []}
      network={network}
      wallets={offers.filter((offer) => offer.family === family).map((offer) => ({ id: String(offer.id), name: offer.name, icon: offer.icon }))}
      address={wallet?.address}
      claimed={claim !== undefined}
      replacing={options !== undefined && wallet !== undefined ? savedAddressReplaced(options, network, wallet.address) : undefined}
      recoverable={confirmed.length === 1}
      automatic={automatic}
      capDisplay={formatRewardCapDisplay(reward.monthlyCapDisplay ?? "")}
      summary={summary}
      existing={review !== undefined && review.review.existingVault !== null}
      pending={pending && flow ? { hash, unclear: flow.phase === "Unclear", entered: flow.slot.hash === "" } : undefined}
      unreadable={unreadable.status === "done" && unreadable.value}
      funding={
        pending && hash !== "" && provisional && provisional.deploymentTransaction === hash.toLowerCase() ? (
          <OwnerProvisionalDeposit
            key={`${provisional.network}:${provisional.vault}:${counted?.period ?? ""}`}
            runtime={runtime}
            deployment={provisional}
            offers={offers}
            connected={wallet?.family === "evm" && wallet.address.toLowerCase() === provisional.owner ? wallet.evm : undefined}
            suggested={suggested}
            counted={counted}
            onOutdated={onOutdated}
            onDepositFinal={onDepositFinal}
            onBusy={(running) => {
              fundingBusyRef.current = running;
              void run(runtime, setupEditing(running));
            }}
            onFinalized={() => void run(runtime, Effect.andThen(setupEditing(fundingBusyRef.current), askRegistrationSoon())).then((done) => done.ok && registration(done.value.registration, false, provisional.network))}
          />
        ) : null
      }
      error={error || (load.status === "failed" ? load.message : "")}
      outdated={load.status === "failed" || asksForReload(error)}
      notice={notice}
      busy={busy}
      working={working}
      onNetwork={(next) => {
        setChosen(next);
        reset();
      }}
      onConnect={(offer) =>
        act(connectSetupWallet(Number(offer.id), network), (connection) => {
          setWallet(connection);
          setReview(undefined);
          onConnected?.(Number(offer.id));
        })
      }
      onChooseAnother={() => setWallet(undefined)}
      onConfirm={() => loaded && options && wallet && act(confirmSetupWallet(wallet, network, githubId, options), (confirmed) => {
        setConfirmation({ loaded, options: confirmed });
        onConfirmed?.();
      }, "confirm")}
      onAutomatic={(next) => {
        setAutomatic(next);
        setReview(undefined);
      }}
      onReview={() => options && act(reviewCreation(options, network, automatic, wallet?.address), setReview, "review")}
      onRecover={() => options && act(reviewCreation(options, network, automatic, undefined), setReview)}
      onCreate={() =>
        wallet &&
        review &&
        act(createVault(wallet, review), (sent) => {
          setReview(undefined);
          setNotice(sent.kept === "saved" ? setupMessages.sent : creationNotKept(sent));
        })
      }
      onChangeReview={() => setReview(undefined)}
      onRegisterExisting={(candidate) => review && act(registerExisting(review, candidate), (shown) => registration(shown, true, review.input.network))}
      onCheck={() => act(checkRegistration(), (done) => registration(done.registration, true, network))}
      onEnterHash={(candidate) => act(enterCreationHash(candidate), (done) => registration(done.registration, true, network))}
      onConfirmUnsent={() =>
        act(confirmCreationUnsent(), () => {
          setReview(undefined);
          setNotice(setupMessages.cleared);
        })
      }
      onClearUnreadable={() => act(clearUnreadableCreation(), () => setCleared((count) => count + 1))}
      onReload={() => {
        reset();
        setReload((count) => count + 1);
      }}
    />
  );
}
