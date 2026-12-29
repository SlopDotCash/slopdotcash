// spec/slopbot/humanChecks.md, "Story: Ask for a hands-on check that only a person can do"; spec/slopbot/humanChecks.md, "Story: Hold the check fee in the requester's own deposit and release 80 to 85 percent on accepted or undisputed completion"; spec/slopbot/humanChecks.md, "Story: Slopbot decides an obvious dispute and a moderator decides the rest, and the resolver signs only the recorded decision"; spec/slopbot/humanChecks.md, "Only a member who takes the request's kind is offered it open, and the requester sees no checker before a claim"; spec/slopbot/humanChecks.md, "Delivery is the browser report plus the checker's on-chain delivery of its digest, and the requester sees the report only after a matching delivery lands"; spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"
import { handsOn } from "@repo/slopbot/client";
import { parseDecimalAmount } from "@repo/settlement/kernels/amounts";
import { Address, Alert, Button, Checkbox, Field, Input, Label, PageHeader, Select, Skeleton, Textarea, WalletChooser } from "@repo/ui";
import { UserCheck } from "lucide-react";
import type { Effect } from "effect";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { SignInPanel } from "../../app/SignInPanel.tsx";
import { useAddress } from "../../app/useAddress.ts";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { useView } from "../account/useView.ts";
import { watchOffers } from "../funding/vault/funding.vibe";
import {
  type CheckAction,
  type ChecksRuntime,
  type ChecksServices,
  type CheckView,
  checkKey,
  checksKey,
  checksRuntime,
  claim,
  connectWallet,
  decide,
  deliverOnChain,
  disputeOnChain,
  loadCheck,
  loadChecks,
  requestCheck,
  sendAction,
  sendDeposit,
} from "./checks.vibe";
import { checkKinds, deadlineLabel, kindLabel, noticeText, phaseLabel, sharePercent, usdc, utcTime, verdictLabel, verdicts } from "./text.ts";

export const CHECKS_PAGE = "/checks";

const heading = "text-xl font-semibold text-foreground";
const card = "flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm";

type Wallet = { readonly id: number; readonly address: string };

type Act = <A, E>(work: Effect.Effect<A, E, ChecksServices>, then?: (value: A) => void) => void;

interface Shared {
  readonly section: ChecksRuntime;
  readonly actor: string;
  readonly wallet: Wallet | undefined;
  readonly busy: boolean;
  readonly act: Act;
  readonly setNotice: (text: string) => void;
  readonly reload: () => void;
}

function sentNotice(hash: string): string {
  return `Sent ${hash}. This check updates once the transaction is final.`;
}

function past(iso: string | null): boolean {
  return iso !== null && Date.parse(iso) <= Date.now();
}

function Facts({ check }: { check: CheckView }) {
  const due = check.deadlineAt === null ? undefined : deadlineLabel(check.phase);
  return (
    <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-1 sm:grid-cols-[max-content_minmax(0,1fr)]">
      <dt className="text-muted-foreground">Fee</dt>
      <dd>{usdc(check.amountMinor)}</dd>
      <dt className="text-muted-foreground">Checker receives ({sharePercent(check.shareBps)})</dt>
      <dd>{usdc(check.checkerMinor)}</dd>
      <dt className="text-muted-foreground">Slop receives</dt>
      <dd>{usdc(check.platformMinor)}</dd>
      {due !== undefined && check.deadlineAt !== null ? (
        <>
          <dt className="text-muted-foreground">{due}</dt>
          <dd>{utcTime(check.deadlineAt)}</dd>
        </>
      ) : null}
      <dt className="text-muted-foreground">Repository ID</dt>
      <dd className="break-all">{check.repositoryId}</dd>
      <dt className="text-muted-foreground">Base revision</dt>
      <dd className="break-all font-mono text-xs">{check.baseRevision}</dd>
      {check.environment !== "" ? (
        <>
          <dt className="text-muted-foreground">Device, browser and system</dt>
          <dd className="break-words">{check.environment}</dd>
        </>
      ) : null}
      {check.checkerWallet !== "" ? (
        <>
          <dt className="text-muted-foreground">Checker wallet</dt>
          <dd><Address value={check.checkerWallet} label="Checker wallet" /></dd>
        </>
      ) : null}
    </dl>
  );
}

function Delivery({ check }: { check: CheckView }) {
  const delivery = check.delivery;
  if (delivery === null) return null;
  return (
    <section aria-label="Report" className="flex flex-col gap-1">
      <h3 className="font-semibold text-foreground">Report: {verdictLabel(delivery.verdict)}</h3>
      <p className="whitespace-pre-line break-words">{delivery.notes}</p>
      {delivery.evidenceDigest !== "" ? <p className="break-all text-muted-foreground">Evidence SHA-256 {delivery.evidenceDigest} ({delivery.evidenceBytes} bytes)</p> : null}
    </section>
  );
}

function Decision({ check }: { check: CheckView }) {
  if (check.phase !== "Disputed") return null;
  const decision = check.decision;
  if (decision === null) return check.escalated ? null : <p>Slopbot is reading this dispute.</p>;
  const outcome = decision.uphold ? "refund the requester" : "pay the checker";
  return (
    <p>
      {decision.byBot
        ? `Decided by Slopbot (${decision.model}, ${decision.provider}, confidence ${(decision.confidenceHundredths / 100).toFixed(2)}): ${outcome}.`
        : `Decided by a moderator: ${outcome}.`}{" "}
      The fee moves once the resolution is final on chain.
    </p>
  );
}

function Outcome({ check }: { check: CheckView }) {
  if (check.creditedMinor !== "0") return <p>{usdc(check.creditedMinor)} is credited in the contract and not yet withdrawn.</p>;
  if (check.phase === "Released") return <p>Paid: {usdc(check.checkerMinor)} to the checker and {check.feeOwedMinor !== "0" ? `${usdc(check.platformMinor)} owed to Slop` : `${usdc(check.platformMinor)} to Slop`}.</p>;
  if (check.phase === "Refunded" || check.phase === "Cancelled") return <p>{usdc(check.amountMinor)} went back to the requester&apos;s wallet.</p>;
  return null;
}

function DepositTerms() {
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
      <li>You deposit the whole fee in USDC on Base from the wallet this request names. Nobody can claim the check before the deposit is final.</li>
      <li>You can revoke it for a full refund until the checker&apos;s delivery lands on chain.</li>
      <li>After delivery you have 72 hours to release the payment or dispute it. With no dispute, anyone can then pay the checker their share.</li>
      <li>Slopbot decides an obviously one-sided dispute; otherwise a moderator decides. The fee then goes back to you whole or is paid as shown.</li>
    </ul>
  );
}

export function DeliverForm({ shared, check }: { shared: Shared; check: CheckView }) {
  const [verdict, setVerdict] = useState("");
  const [notes, setNotes] = useState("");
  const [evidence, setEvidence] = useState("");
  const [bytes, setBytes] = useState("");
  const [problem, setProblem] = useState("");
  const required = handsOn(check.kind as Parameters<typeof handsOn>[0]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const size = bytes.trim() === "" ? 0 : Number(bytes.trim());
    if (verdict === "" || notes.trim() === "") return setProblem("Choose a verdict and add your notes.");
    if ((required || evidence.trim() !== "") && (!/^[0-9a-f]{64}$/u.test(evidence.trim()) || !Number.isSafeInteger(size) || size <= 0))
      return setProblem("Give the evidence SHA-256 in lowercase hexadecimal and its size in bytes.");
    if (shared.wallet === undefined) return setProblem("Connect your Base wallet first.");
    setProblem("");
    shared.act(deliverOnChain(shared.actor, shared.wallet.id, check, verdict, notes.trim(), evidence.trim(), size),
      (hash) => {
        shared.setNotice(sentNotice(hash));
        shared.reload();
      },
    );
  };
  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <Field label="Verdict">
        <Select value={verdict} disabled={shared.busy} onChange={(event) => setVerdict(event.target.value)}>
          <option value="">Choose a verdict</option>
          {verdicts.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
      </Field>
      <Field label="Notes">
        <Textarea rows={4} value={notes} disabled={shared.busy} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      <Field label={required ? "Recording or step log SHA-256" : "Recording or step log SHA-256 (optional)"}>
        <Input className="font-mono" value={evidence} disabled={shared.busy} onChange={(event) => setEvidence(event.target.value)} />
      </Field>
      <Field label="Recording or step log size in bytes" error={problem || undefined}>
        <Input inputMode="numeric" value={bytes} disabled={shared.busy} onChange={(event) => setBytes(event.target.value)} />
      </Field>
      <div>
        <Button type="submit" loading={shared.busy}>Deliver</Button>
      </div>
    </form>
  );
}

export function DisputeForm({ shared, check }: { shared: Shared; check: CheckView }) {
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim() === "") return setProblem("Say what was wrong with the check.");
    if (shared.wallet === undefined) return setProblem("Connect the wallet this request names first.");
    setProblem("");
    shared.act(disputeOnChain(shared.actor, shared.wallet.id, check, reason.trim()), (hash) => shared.setNotice(sentNotice(hash)));
  };
  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <Field label="Dispute reason" error={problem || undefined}>
        <Textarea rows={3} value={reason} disabled={shared.busy} onChange={(event) => setReason(event.target.value)} />
      </Field>
      <div>
        <Button type="submit" variant="outline" loading={shared.busy}>Dispute</Button>
      </div>
    </form>
  );
}

function Actions({ shared, check }: { shared: Shared; check: CheckView }) {
  const chain = (action: CheckAction, label: string, variant: "primary" | "outline" = "primary") => (
    <Button
      variant={variant}
      loading={shared.busy}
      disabled={shared.wallet === undefined}
      onClick={() => shared.wallet && shared.act(sendAction(shared.wallet.id, check, check.depositId, action), (hash) => shared.setNotice(sentNotice(hash)))}
    >
      {label}
    </Button>
  );
  const lapsed = past(check.deadlineAt);
  if (check.creditedMinor !== "0" && shared.wallet !== undefined && shared.wallet.address.toLowerCase() === check.creditPayee)
    return <div>{chain({ kind: "withdrawCredit", payee: shared.wallet.address.toLowerCase() }, `Withdraw ${usdc(check.creditedMinor)}`)}</div>;
  const collect = check.phase === "Delivered" && lapsed ? chain({ kind: "collect" }, "Pay the checker's share") : null;
  if (check.role === "offered")
    return (
      <div>
        <Button loading={shared.busy} onClick={() => shared.act(claim(shared.actor, check.checkId), () => shared.reload())}>
          Claim
        </Button>
      </div>
    );
  if (check.role === "moderator") {
    if (check.phase !== "Disputed" || !check.escalated || check.decision !== null) return null;
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="destructive" loading={shared.busy} onClick={() => shared.act(decide(shared.actor, check.checkId, true), () => shared.reload())}>
          Refund the requester
        </Button>
        <Button variant="secondary" loading={shared.busy} onClick={() => shared.act(decide(shared.actor, check.checkId, false), () => shared.reload())}>
          Pay the checker
        </Button>
      </div>
    );
  }
  if (check.role === "checker") {
    if (check.phase === "Claimed") return <p>Waiting for the requester to assign your wallet on chain.</p>;
    if (check.phase === "Assigned" && check.delivery === null) return lapsed ? <p>The delivery window has ended.</p> : <DeliverForm shared={shared} check={check} />;
    if (check.phase === "Assigned" && check.delivery !== null) return <div className="flex flex-wrap gap-2">{chain({ kind: "deliver", reportDigest: check.delivery.reportDigest }, "Send the delivery from your wallet")}</div>;
    return collect;
  }
  if (check.phase === "Requested")
    return (
      <div className="flex flex-col gap-3">
        <DepositTerms />
        <div>
          <Button
            loading={shared.busy}
            disabled={shared.wallet === undefined}
            onClick={() =>
              shared.wallet &&
              shared.act(sendDeposit(shared.wallet.id, check), (sent) =>
                shared.setNotice(sent.kind === "approval" ? "Approval sent. Deposit again once it is confirmed." : sent.kind === "batch" ? "Sent. This check opens once the deposit is final." : sentNotice(sent.hash)),
              )
            }
          >
            Deposit {usdc(check.amountMinor)}
          </Button>
        </div>
      </div>
    );
  if (check.phase === "Open" || check.phase === "Claimed" || check.phase === "Assigned")
    return (
      <div className="flex flex-wrap gap-2">
        {check.phase === "Claimed" ? chain({ kind: "assign", checker: check.checkerWallet }, "Assign the checker") : null}
        {check.phase === "Assigned" && lapsed ? chain({ kind: "reopen" }, "Reopen for another checker", "outline") : null}
        {chain({ kind: "revoke" }, `Revoke and refund ${usdc(check.amountMinor)}`, "outline")}
      </div>
    );
  if (check.phase === "Delivered")
    return lapsed ? collect : (
      <div className="flex flex-col gap-3">
        <div>{chain({ kind: "release" }, "Release the payment")}</div>
        <DisputeForm shared={shared} check={check} />
      </div>
    );
  return null;
}

function CheckCard({ shared, check }: { shared: Shared; check: CheckView }) {
  const notices = check.notices.map(noticeText).filter((text): text is string => text !== undefined);
  return (
    <article aria-label={`${kindLabel(check.kind)} check`} className={card}>
      <h3 className="font-semibold text-foreground">
        {kindLabel(check.kind)} · {phaseLabel(check.phase)}
      </h3>
      <Facts check={check} />
      {notices.map((text) => <Alert key={text}>{text}</Alert>)}
      <Delivery check={check} />
      {check.steps !== null ? <p className="whitespace-pre-line break-words">Steps: {check.steps}</p> : null}
      {check.disputeReason !== null ? <p className="whitespace-pre-line break-words">Dispute reason: {check.disputeReason}</p> : null}
      <Decision check={check} />
      <Outcome check={check} />
      <Actions shared={shared} check={check} />
    </article>
  );
}

export function RequestForm({ shared, shareBps }: { shared: Shared; shareBps: number }) {
  const redactedId = useId();
  const [kind, setKind] = useState<string>("ManualQa");
  const [repositoryId, setRepositoryId] = useState("");
  const [baseRevision, setBaseRevision] = useState("");
  const [diffDigest, setDiffDigest] = useState("");
  const [summaryDigest, setSummaryDigest] = useState("");
  const [packageBytes, setPackageBytes] = useState("");
  const [steps, setSteps] = useState("");
  const [environment, setEnvironment] = useState("");
  const [fee, setFee] = useState("");
  const [redacted, setRedacted] = useState(false);
  const [problem, setProblem] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amount = parseDecimalAmount({ text: fee.trim(), decimals: 6 });
    const repository = Number(repositoryId.trim());
    const size = Number(packageBytes.trim());
    if (amount.kind === "Refused") return setProblem("Enter the fee in USDC, from 1.00 to 500.00.");
    if (!Number.isSafeInteger(repository) || repository <= 0 || !Number.isSafeInteger(size) || size <= 0) return setProblem("Enter the repository ID and the package size as whole numbers.");
    if (handsOn(kind as Parameters<typeof handsOn>[0]) && steps.trim() === "") return setProblem("Write the steps the checker follows.");
    if (!redacted) return setProblem("Confirm the package holds no credentials, keys or secrets.");
    if (shared.wallet === undefined) return setProblem("Connect the Base wallet you will deposit from.");
    setProblem("");
    shared.act(
      requestCheck(shared.actor, {
        kind,
        ...(steps.trim() === "" ? {} : { steps: steps.trim() }),
        ...(kind === "DeviceTest" ? { environment: environment.trim() } : {}),
        repositoryId: repository,
        baseRevision: baseRevision.trim(),
        diffDigest: diffDigest.trim(),
        summaryDigest: summaryDigest.trim(),
        packageBytes: size,
        redacted,
        feeMinor: amount.amount.toString(),
        wallet: shared.wallet.address,
      }),
      () => {
        shared.setNotice("Request saved. Deposit the fee to open it.");
        shared.reload();
      },
    );
  };
  return (
    <form className={card} onSubmit={submit} aria-label="Request a check">
      <Field label="Kind">
        <Select value={kind} disabled={shared.busy} onChange={(event) => setKind(event.target.value)}>
          {checkKinds.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
      </Field>
      <Field label="Repository ID">
        <Input inputMode="numeric" value={repositoryId} disabled={shared.busy} onChange={(event) => setRepositoryId(event.target.value)} />
      </Field>
      <Field label="Base revision">
        <Input className="font-mono" value={baseRevision} disabled={shared.busy} onChange={(event) => setBaseRevision(event.target.value)} />
      </Field>
      <Field label="Diff SHA-256">
        <Input className="font-mono" value={diffDigest} disabled={shared.busy} onChange={(event) => setDiffDigest(event.target.value)} />
      </Field>
      <Field label="Brief SHA-256">
        <Input className="font-mono" value={summaryDigest} disabled={shared.busy} onChange={(event) => setSummaryDigest(event.target.value)} />
      </Field>
      <Field label="Package size in bytes">
        <Input inputMode="numeric" value={packageBytes} disabled={shared.busy} onChange={(event) => setPackageBytes(event.target.value)} />
      </Field>
      <Field label={handsOn(kind as Parameters<typeof handsOn>[0]) ? "Test steps" : "Test steps (optional)"}>
        <Textarea rows={4} maxLength={8000} value={steps} disabled={shared.busy} onChange={(event) => setSteps(event.target.value)} />
      </Field>
      {kind === "DeviceTest" ? (
        <Field label="Device, browser and system">
          <Input value={environment} disabled={shared.busy} onChange={(event) => setEnvironment(event.target.value)} />
        </Field>
      ) : null}
      <Field label="Fee in USDC (1.00 to 500.00)">
        <Input inputMode="decimal" value={fee} disabled={shared.busy} onChange={(event) => setFee(event.target.value)} />
      </Field>
      <div className="flex items-start gap-3">
        <Checkbox id={redactedId} checked={redacted} disabled={shared.busy} onCheckedChange={(checked) => setRedacted(checked === true)} />
        <Label htmlFor={redactedId}>The package holds no credentials, keys or secrets.</Label>
      </div>
      <p className="text-muted-foreground">The checker receives {sharePercent(shareBps)} of the fee and Slop the rest.</p>
      <DepositTerms />
      {problem ? <Alert variant="destructive">{problem}</Alert> : null}
      <div>
        <Button type="submit" loading={shared.busy}>Save request</Button>
      </div>
    </form>
  );
}

function Group({ title, checks, empty, shared }: { title: string; checks: ReadonlyArray<CheckView>; empty: ReactNode; shared: Shared }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className={heading}>{title}</h2>
      {checks.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : checks.map((check) => <CheckCard key={check.checkId} shared={shared} check={check} />)}
    </section>
  );
}

function Linked({ shared, checkId }: { shared: Shared; checkId: string }) {
  const key = checkKey(shared.actor, checkId);
  const read = usePrivateOnce(shared.section, key, () => loadCheck(shared.actor, checkId));
  if (read.status === "running") return <Skeleton shape="lines" count={3} label="Loading the check" />;
  if (read.status === "failed")
    return <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(shared.section, key)}>Try again</Button>}>{read.message}</Alert>;
  if (read.value === null) return <p>This check is not yours to see.</p>;
  return <CheckCard shared={shared} check={read.value} />;
}

function SignedInChecks({ runtime, actor }: { runtime: PageRuntime; actor: string }) {
  const section = checksRuntime(runtime);
  const key = checksKey(actor);
  const read = usePrivateOnce(section, key, () => loadChecks(actor));
  const offers = useView(section, watchOffers) ?? [];
  const { busy, error, notice, setNotice, act } = useAction(section);
  const [wallet, setWallet] = useState<Wallet>();
  const address = useAddress();
  const linked = new URLSearchParams(address.split("?")[1]?.split("#")[0] ?? "").get("check");
  const linkedId = linked !== null && /^0x[0-9a-f]{64}$/u.test(linked) ? linked : undefined;
  const reload = () => {
    retryOnce(section, key);
    if (linkedId !== undefined) retryOnce(section, checkKey(actor, linkedId));
  };
  if (read.status === "running") return <Skeleton shape="lines" count={4} label="Loading your checks" />;
  if (read.status === "failed")
    return <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(section, key)}>Try again</Button>}>{read.message}</Alert>;
  const list = read.value;
  const shared: Shared = { section, actor, wallet, busy, act, setNotice, reload };
  return (
    <div className="flex flex-col gap-8">
      <WalletChooser
        legend="Base wallet"
        wallets={offers.filter((offer) => offer.family === "evm").map((offer) => ({ id: String(offer.id), name: offer.name, icon: offer.icon }))}
        address={wallet?.address}
        disabled={busy}
        onConnect={(option) => act(connectWallet(Number(option.id)), (connected) => setWallet({ id: Number(option.id), address: connected }))}
      />
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <p role="status" className="break-all">{notice}</p> : null}
      {linkedId !== undefined ? <Linked shared={shared} checkId={linkedId} /> : null}
      <section aria-label="Request a check" className="flex flex-col gap-3">
        <h2 className={heading}>Request a check</h2>
        {list.taking ? <RequestForm shared={shared} shareBps={list.shareBps} /> : <p className="text-sm text-muted-foreground">Paid checks are not taking requests.</p>}
      </section>
      <Group title="Your requests" checks={list.mine} empty="No requests yet." shared={shared} />
      <Group
        title="Open checks you can take"
        checks={list.offered}
        empty={<>None open of the kinds you take. <a className="text-primary underline underline-offset-4" href="/account#paid-checks">Choose the kinds you take</a></>}
        shared={shared}
      />
      <Group title="Checks you claimed" checks={list.claimed} empty="None." shared={shared} />
    </div>
  );
}

export function ChecksPage({ runtime }: { runtime: PageRuntime }) {
  const shown = useSession(runtime);
  return (
    <PageShell width="md" gap="6">
      <PageHeader title="Human checks" icon={<UserCheck className="size-6 text-primary" />} />
      {shown === undefined || shown.view.status === "checking" ? (
        <Skeleton label="Checking sign-in" className="h-12 w-52" />
      ) : shown.view.status !== "signedIn" || shown.view.session.wallet === true ? (
        shown.view.status !== "signedIn" ? (
          <SignInPanel view={shown.view} href={loginHrefFor(shown, CHECKS_PAGE)} purpose="Sign in with GitHub to request or take paid checks." />
        ) : (
          <p>Sign in with GitHub to request or take paid checks.</p>
        )
      ) : (
        <SignedInChecks key={shown.view.session.githubId} runtime={runtime} actor={shown.view.session.githubId} />
      )}
    </PageShell>
  );
}
