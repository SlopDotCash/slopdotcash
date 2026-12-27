// spec/settlement/prizePots.md, "Story: Register the vault of a prize pot"; spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"; spec/settlement/prizePots.md, "Story: Sponsor picks name their source"; spec/contracts/evmPrize.md, "The sponsor commits attested picks only between the window end and the payout deadline"; spec/contracts/evmPrize.md, "The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"; spec/settlement/prizePots.md, "The sponsor follows a picks list to its signature or its refusal"
import type { PrizeAttestation, PrizeListedPick, PrizePick, PrizePot, PrizeSolanaAttestation } from "@repo/settlement/client";
import { parseDecimalAmount } from "@repo/settlement/kernels/amounts";
import { Alert, Button, Field, Input } from "@repo/ui";
import type { Effect } from "effect";
import { type ReactNode, useState } from "react";
import { useMounted } from "../../app/hooks.ts";
import { prizeReviewed } from "./gate.ts";
import { onSolana } from "./solanaReads.vibe";
import { commitPicks, createVault, existingPicks, followRegistration, objectSplit, type PrizeRuntime, type PrizeServices, registerVault, submitPicks, waitPicks, withdrawUnused } from "./reads.vibe";
import { amountOf, decimalsOf, inReview, prizeText, refusedText, withdrawable } from "./text.ts";

export interface Wallet {
  readonly id: number;
  readonly address: string;
}

type Act = <A, E>(work: Effect.Effect<A, E, PrizeServices>, then?: (value: A) => void) => void;

interface Controls {
  readonly section: PrizeRuntime;
  readonly pot: PrizePot;
  readonly now: number;
  readonly actor: string;
  readonly wallet: Wallet | undefined;
  readonly busy: boolean;
  readonly act: Act;
  readonly reload: () => void;
  readonly followMs: number;
  readonly stepWaitMs: number;
  readonly symbol: string;
  readonly registrationRefusal: string;
  readonly setRegistrationRefusal: (text: string) => void;
}

interface Row {
  readonly key: number;
  readonly login: string;
  readonly amount: string;
  readonly reason: string;
}

const emptyRow = (key: number): Row => ({ key, login: "", amount: "", reason: "" });
const heading = "text-xl font-semibold text-foreground";
const awardsOf = (attestation: PrizeAttestation | PrizeSolanaAttestation) => ("entries" in attestation ? attestation.entries : attestation.chunks.flat());

function RegistrationWait({ section, actor, pot, followMs, reload, setRegistrationRefusal }: Pick<Controls, "section" | "actor" | "pot" | "followMs" | "reload" | "setRegistrationRefusal">) {
  useMounted(section, () => followRegistration(actor, pot.id, followMs, reload, setRegistrationRefusal));
  return <p role="status">{prizeText.waitingVault}</p>;
}

function CreationHash({ pot, actor, busy, act, reload }: Pick<Controls, "pot" | "actor" | "busy" | "act" | "reload">) {
  const [hash, setHash] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <Field label="Creation transaction">
        <Input value={hash} autoComplete="off" spellCheck={false} onChange={(event) => setHash(event.target.value)} />
      </Field>
      <div>
        <Button variant="secondary" loading={busy} disabled={hash.trim() === ""} onClick={() => act(registerVault(actor, pot.id, hash.trim()), reload)}>Register the vault</Button>
      </div>
    </div>
  );
}

function SignatureWait({ section, pot, actor, batch, followMs, stepWaitMs, wallet, busy, act, reload, onDone, form }: Pick<Controls, "section" | "pot" | "actor" | "followMs" | "stepWaitMs" | "wallet" | "busy" | "act" | "reload"> & { batch: number; onDone: () => void; form: (refusal: string) => ReactNode }) {
  const outcome = useMounted(section, () => waitPicks(actor, pot, batch, followMs));
  const [prompt, setPrompt] = useState<number>();
  if (outcome.status !== "done") return <p role="status">{prizeText.waitingSignature}</p>;
  if (outcome.value.kind === "refused") return form(outcome.value.refusal);
  const { attestation, picks } = outcome.value;
  const loginOf = new Map(picks.map((pick: PrizeListedPick) => [pick.actorId, pick.login]));
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Picks to commit" className="flex flex-col gap-2">
        {awardsOf(attestation).map((award) => (
          <li key={award.sourceDigest} className="flex flex-wrap gap-x-3 break-words">
            <span className="font-semibold">{loginOf.has(award.actorId) ? `@${loginOf.get(award.actorId) ?? ""}` : `GitHub id ${award.actorId}`}</span>
            <span>{amountOf(pot, award.gross)}</span>
            <span className="text-muted-foreground">{award.reason ?? ""}</span>
          </li>
        ))}
      </ul>
      <div>
        <Button loading={busy} disabled={wallet === undefined} onClick={() => {
          if (wallet === undefined) return;
          setPrompt(1);
          act(commitPicks(wallet.id, pot, attestation, picks, stepWaitMs, () => setPrompt((shown) => (shown ?? 0) + 1)), () => {
            onDone();
            reload();
          });
        }}>
          Commit picks in wallet
        </Button>
      </div>
      {busy && prompt !== undefined && "entries" in attestation ? <p role="status">{`Step ${prompt}: approve in your wallet`}</p> : null}
    </div>
  );
}

function PicksForm(props: Controls) {
  const [probe, setProbe] = useState(0);
  return <PicksFormBody key={probe} {...props} onRetry={() => setProbe(probe + 1)} />;
}

function PicksFormBody(props: Controls & { readonly onRetry: () => void }) {
  const { section, pot, actor, busy, act, reload, symbol, onRetry } = props;
  const [rows, setRows] = useState<ReadonlyArray<Row>>(() => [emptyRow(0)]);
  const [problem, setProblem] = useState("");
  const [submitted, setSubmitted] = useState<{ readonly batch: number; readonly attempt: number }>();
  const [followed, setFollowed] = useState(true);
  const batches = pot.chain?.picksBatches;
  const batch = batches === undefined ? undefined : batches + 1;
  const existing = useMounted(section, () => existingPicks(actor, pot.id, batch));
  const edit = (index: number, change: Partial<Row>) => setRows(rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  const submit = () => {
    if (batch === undefined) return;
    const picks: PrizePick[] = [];
    for (const row of rows) {
      const parsed = parseDecimalAmount({ text: row.amount.trim(), decimals: decimalsOf(pot) });
      if (parsed.kind === "Refused") return setProblem("Enter each amount as a positive number.");
      picks.push({ login: row.login.trim(), amount: parsed.amount.toString(), reason: row.reason.trim() });
    }
    setProblem("");
    act(submitPicks(actor, pot.id, batch, picks), () => setSubmitted({ batch, attempt: (submitted?.attempt ?? 0) + 1 }));
  };
  const form = (refused?: string) => (
    <section aria-label="Pick the winners" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className={heading}>Pick the winners</h2>
      <p className="text-sm text-muted-foreground">Name each GitHub account, the amount and a public reason. Your own accounts and Slop's team accounts cannot receive an award.</p>
      {refused === undefined ? null : <Alert variant="destructive">{refusedText(refused)}</Alert>}
      {rows.map((row, index) => (
        <fieldset key={row.key} className="grid min-w-0 gap-3 md:grid-cols-[1fr_1fr_2fr]">
          <legend className="sr-only">Pick {index + 1}</legend>
          <Field label={`GitHub login ${index + 1}`}>
            <Input value={row.login} autoComplete="off" onChange={(event) => edit(index, { login: event.target.value })} />
          </Field>
          <Field label={`Amount ${index + 1} (${symbol})`}>
            <Input inputMode="decimal" value={row.amount} onChange={(event) => edit(index, { amount: event.target.value })} />
          </Field>
          <Field label={`Reason ${index + 1}`}>
            <Input value={row.reason} onChange={(event) => edit(index, { reason: event.target.value })} />
          </Field>
        </fieldset>
      ))}
      {batch === undefined ? <Alert variant="destructive" action={<Button variant="secondary" onClick={reload}>Retry</Button>}>The chain could not be read.</Alert> : null}
      {problem ? <Alert variant="destructive">{problem}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy || rows.length >= 50} onClick={() => setRows([...rows, emptyRow(Math.max(...rows.map((row) => row.key)) + 1)])}>Add a pick</Button>
        <Button loading={busy} disabled={batch === undefined} onClick={submit}>Submit picks</Button>
      </div>
    </section>
  );
  if (submitted !== undefined) return <SignatureWait key={submitted.attempt} {...props} batch={submitted.batch} onDone={() => setSubmitted(undefined)} form={form} />;
  if (existing.status === "failed") return <Alert variant="destructive" action={<Button variant="secondary" onClick={onRetry}>Retry</Button>}>Your earlier picks list could not be checked.</Alert>;
  if (followed && batch !== undefined && existing.status === "done" && existing.value) return <SignatureWait key="existing" {...props} batch={batch} onDone={() => setFollowed(false)} form={form} />;
  return form();
}

export function PrizeSponsorControls(props: Controls) {
  const { section, pot, now, actor, wallet, busy, act, reload, followMs, registrationRefusal, setRegistrationRefusal } = props;
  const solana = onSolana(pot);
  const creatable = prizeReviewed(pot.network) && (solana || pot.createCall !== undefined);
  const send = <A, E>(work: (walletId: number) => Effect.Effect<A, E, PrizeServices>) => () => wallet !== undefined && act(work(wallet.id), reload);
  const picksOpen = pot.rule === "picks" && pot.status === "registered" && now >= pot.windowEnd && now < pot.payoutDeadline;
  return (
    <section aria-label="Sponsor" className="flex flex-col gap-3">
      <h2 className={heading}>Sponsor</h2>
      {wallet === undefined ? <p className="text-sm text-muted-foreground">Connect the wallet that created this prize to act on it.</p> : null}
      {pot.status === "draft" && registrationRefusal ? <Alert variant="destructive">{registrationRefusal}</Alert> : null}
      {pot.status === "draft" ? (
        now >= pot.windowEnd ? (
          <p><a className="text-primary underline underline-offset-4" href="/prizes/new">{prizeText.endedDraft}</a></p>
        ) : creatable ? (
          <>
            {solana ? <p className="text-sm text-muted-foreground">Use the Solana wallet registered to your account in Settings.</p> : null}
            <div>
              <Button loading={busy} disabled={wallet === undefined} onClick={() => {
                if (wallet === undefined) return;
                setRegistrationRefusal("");
                act(createVault(wallet.id, actor, pot), reload);
              }}>Create the vault</Button>
            </div>
            <CreationHash pot={pot} actor={actor} busy={busy} act={act} reload={reload} />
          </>
        ) : (
          <p>{prizeText.notOpenHere}</p>
        )
      ) : null}
      {pot.status === "sent" ? (
        <>
          <RegistrationWait section={section} actor={actor} pot={pot} followMs={followMs} reload={reload} setRegistrationRefusal={setRegistrationRefusal} />
          <CreationHash pot={pot} actor={actor} busy={busy} act={act} reload={reload} />
        </>
      ) : null}
      {picksOpen ? <PicksForm key={`${pot.id}:${pot.chain?.picksBatches ?? "unread"}`} {...props} /> : null}
      {inReview(pot, now) ? (
        <div>
          <Button variant="secondary" loading={busy} disabled={wallet === undefined} onClick={send((walletId) => objectSplit(walletId, pot))}>Object to this split</Button>
        </div>
      ) : null}
      {withdrawable(pot, now) ? (
        <div>
          <Button variant="secondary" loading={busy} disabled={wallet === undefined} onClick={send((walletId) => withdrawUnused(walletId, pot))}>Withdraw unused money</Button>
        </div>
      ) : null}
    </section>
  );
}
