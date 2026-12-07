// spec/settlement/prizePots.md, "Story: Register the vault of a prize pot"; spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"; spec/settlement/prizePots.md, "Story: Sponsor picks name their source"; spec/contracts/evmPrize.md, "The sponsor commits attested picks only between the window end and the payout deadline"; spec/contracts/evmPrize.md, "The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"
import { reviewedPrizeFactory } from "@repo/settlement/chain/evm/prizeFactory";
import type { PrizePick, PrizePot } from "@repo/settlement/client";
import { parseDecimalAmount } from "@repo/settlement/kernels/amounts";
import { Alert, Button, Field, Input } from "@repo/ui";
import type { Effect } from "effect";
import { useState } from "react";
import { useMounted } from "../../app/hooks.ts";
import { commitPicks, createVault, objectSplit, type PrizeRuntime, type PrizeServices, submitPicks, waitAttestation, followRegistration, withdrawUnused } from "./reads.vibe";
import { inReview, prizeDecimals, prizeText, withdrawable } from "./text.ts";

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
  readonly symbol: string;
}

interface Row {
  readonly key: number;
  readonly login: string;
  readonly amount: string;
  readonly reason: string;
}

const emptyRow = (key: number): Row => ({ key, login: "", amount: "", reason: "" });
const heading = "text-xl font-semibold text-foreground";

function RegistrationWait({ section, actor, pot, followMs, reload }: Pick<Controls, "section" | "actor" | "pot" | "followMs" | "reload">) {
  useMounted(section, () => followRegistration(actor, pot.id, followMs, reload));
  return <p role="status">{prizeText.waitingVault}</p>;
}

function SignatureWait({ section, pot, batch, followMs, wallet, busy, act, reload, onDone }: Pick<Controls, "section" | "pot" | "followMs" | "wallet" | "busy" | "act" | "reload"> & { batch: number; onDone: () => void }) {
  const signed = useMounted(section, () => waitAttestation(pot, batch, followMs));
  if (signed.status !== "done") return <p role="status">{prizeText.waitingSignature}</p>;
  const attestation = signed.value;
  return (
    <div>
      <Button loading={busy} disabled={wallet === undefined} onClick={() => wallet !== undefined && act(commitPicks(wallet.id, pot, attestation), () => {
        onDone();
        reload();
      })}>
        Commit picks in wallet
      </Button>
    </div>
  );
}

function PicksForm(props: Controls) {
  const { pot, actor, busy, act, symbol } = props;
  const [rows, setRows] = useState<ReadonlyArray<Row>>(() => [emptyRow(0)]);
  const [problem, setProblem] = useState("");
  const [submitted, setSubmitted] = useState<{ readonly batch: number; readonly refused: boolean }>();
  const batch = (pot.chain?.picksBatches ?? 0) + 1;
  const edit = (index: number, change: Partial<Row>) => setRows(rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  const submit = () => {
    const picks: PrizePick[] = [];
    for (const row of rows) {
      const parsed = parseDecimalAmount({ text: row.amount.trim(), decimals: prizeDecimals });
      if (parsed.kind === "Refused") return setProblem("Enter each amount as a positive number.");
      picks.push({ login: row.login.trim(), amount: parsed.amount.toString(), reason: row.reason.trim() });
    }
    setProblem("");
    act(submitPicks(actor, pot.id, batch, picks), (answer) => setSubmitted({ batch, refused: answer.status === "refused" }));
  };
  if (submitted !== undefined && !submitted.refused) return <SignatureWait {...props} batch={submitted.batch} onDone={() => setSubmitted(undefined)} />;
  return (
    <section aria-label="Pick the winners" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className={heading}>Pick the winners</h2>
      <p className="text-sm text-muted-foreground">Name each GitHub account, the amount and a public reason. Your own accounts and Slop's team accounts cannot receive an award.</p>
      {submitted?.refused ? <Alert variant="destructive">{prizeText.refused}</Alert> : null}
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
      {problem ? <Alert variant="destructive">{problem}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy || rows.length >= 50} onClick={() => setRows([...rows, emptyRow(Math.max(...rows.map((row) => row.key)) + 1)])}>Add a pick</Button>
        <Button loading={busy} onClick={submit}>Submit picks</Button>
      </div>
    </section>
  );
}

export function PrizeSponsorControls(props: Controls) {
  const { section, pot, now, actor, wallet, busy, act, reload, followMs } = props;
  const reviewed = reviewedPrizeFactory(pot.network);
  const send = <A, E>(work: (walletId: number) => Effect.Effect<A, E, PrizeServices>) => () => wallet !== undefined && act(work(wallet.id), reload);
  const picksOpen = pot.rule === "picks" && pot.status === "registered" && now >= pot.windowEnd && now < pot.payoutDeadline;
  return (
    <section aria-label="Sponsor" className="flex flex-col gap-3">
      <h2 className={heading}>Sponsor</h2>
      {wallet === undefined ? <p className="text-sm text-muted-foreground">Connect the wallet that created this pot to act on it.</p> : null}
      {pot.status === "draft" ? (
        reviewed !== undefined && pot.createCall !== undefined ? (
          <div>
            <Button loading={busy} disabled={wallet === undefined} onClick={() => wallet !== undefined && act(createVault(wallet.id, actor, pot), reload)}>Create the vault</Button>
          </div>
        ) : (
          <p>{prizeText.notOpenHere}</p>
        )
      ) : null}
      {pot.status === "sent" ? <RegistrationWait section={section} actor={actor} pot={pot} followMs={followMs} reload={reload} /> : null}
      {picksOpen ? <PicksForm {...props} /> : null}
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
