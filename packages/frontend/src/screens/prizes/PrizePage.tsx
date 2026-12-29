// spec/frontend/wallets.md, "A prize offers only wallets of its network's family"; spec/settlement/prizePots.md, "Story: List funded prize pots"; spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"; spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"; spec/contracts/evmPrize.md, "Story: Create and fund a prize pot"; spec/contracts/evmPrize.md, "Anyone deposits the exact amount until the window ends, and a deposit gives no refund right"; spec/frontend/requests.md, "Only the current request may publish its validated result"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import type { PrizePot, PrizeStandings } from "@repo/settlement/client";
import { parseDecimalAmount } from "@repo/settlement/kernels/amounts";
import { NETWORKS } from "@repo/settlement/kernels/networks";
import { Alert, Button, Field, Input, PageHeader, Skeleton, WalletChooser } from "@repo/ui";
import { type ReactNode, useState } from "react";
import { retryOnce, useAction, useNow, useOnce } from "../../app/hooks.ts";
import type { PageProps } from "../../app/pages.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { useSession } from "../../app/useSession.ts";
import { prizeOffersWallet } from "../../../gen/frontend__wallets.ts";
import { useView } from "../account/useView.ts";
import { watchOffers } from "../funding/vault/funding.vibe";
import { PrizeFacts } from "./PrizesPage.tsx";
import { PrizeSponsorControls, type Wallet } from "./PrizeSponsorControls.tsx";
import { connectWallet, fundPot, loadPot, loadStandings, potKey, prizeFollowMs, prizeRuntime, prizeStepWaitMs, standingsKey } from "./reads.vibe";
import { amountOf, cutText, decimalsOf, fundingText, missedText, prizeText, splitText, symbolOf } from "./text.ts";

export { symbolOf };


const heading = "text-xl font-semibold text-foreground";

function usePot(runtime: PageRuntime, id: string) {
  const section = prizeRuntime(runtime);
  return { section, read: useOnce(section, potKey(id), () => loadPot(id)) };
}

export function PrizeHeadOf({ runtime, id, children }: { runtime: PageRuntime; id: string; children: (pot: { readonly title: string; readonly status: PrizePot["status"] } | null) => ReactNode }) {
  const { read } = usePot(runtime, id);
  return read.status === "done" ? children(read.value) : read.status === "failed" ? children(null) : null;
}

function StandingRows({ pot, rows, estimate }: { pot: PrizePot; rows: PrizeStandings["standings"]; estimate: boolean }) {
  return (
    <ol className="flex flex-col gap-1">
      {rows.map((row) => (
        <li key={row.login} className="break-words">
          @{row.login}: {estimate ? `${row.points} points, about ` : ""}{amountOf(pot, row.amount)}
        </li>
      ))}
    </ol>
  );
}

function Standings({ runtime, pot }: { runtime: PageRuntime; pot: PrizePot }) {
  const read = useOnce(prizeRuntime(runtime), standingsKey(pot.id), () => loadStandings(pot.id));
  if (read.status === "running") return null;
  if (read.status === "failed") return <p>{prizeText.standingsFailed}</p>;
  const shown = read.value;
  if (shown.view === "missed") return <p>{missedText(shown.backstopAt)}</p>;
  if (shown.view === "not_scored") return <p>{prizeText.standingsPending}</p>;
  const proposed = shown.view === "proposed";
  return (
    <>
      {proposed ? <p>Proposed split, round {shown.round}</p> : <p>{prizeText.standingsLive}</p>}
      {shown.waiting !== undefined ? <p>{prizeText.standingsWaiting}</p> : shown.standings.length === 0 ? <p>{prizeText.standings}</p> : <StandingRows pot={pot} rows={shown.standings} estimate={!proposed} />}
      {shown.cut !== undefined && shown.cut > 0 ? <p>{cutText(shown.cut)}</p> : null}
    </>
  );
}

function Settled({ runtime, pot }: { runtime: PageRuntime; pot: PrizePot }) {
  if (pot.rule === "picks") {
    const batches = pot.chain?.picksBatches;
    if (batches === undefined) return null;
    return <p>Committed picks: {batches} {batches === 1 ? "batch" : "batches"}</p>;
  }
  const chain = splitText(pot);
  return (
    <section aria-label="Standings" className="flex flex-col gap-2">
      <h2 className={heading}>Standings</h2>
      {chain === undefined ? null : <p>{chain}</p>}
      <Standings runtime={runtime} pot={pot} />
    </section>
  );
}

export function PrizeView({ runtime, route, followMs, stepWaitMs }: PageProps & { followMs: number; stepWaitMs: number }) {
  const id = route.prizeId;
  const { section, read } = usePot(runtime, id);
  const shown = useSession(runtime);
  const now = Math.floor(useNow() / 1000);
  const offers = useView(section, watchOffers) ?? [];
  const { busy, error, notice, setNotice, act } = useAction(section);
  const [wallet, setWallet] = useState<Wallet>();
  const [amount, setAmount] = useState("");
  const [problem, setProblem] = useState("");
  const [registrationRefusal, setRegistrationRefusal] = useState("");
  const [held, setHeld] = useState<{ readonly id: string; readonly pot: PrizePot } | null>(null);
  if (read.status === "done" && read.value !== null && held?.pot !== read.value) setHeld({ id, pot: read.value });
  if (read.status === "done" && read.value === null && held?.id === id) setHeld(null);
  const heldPot = held?.id === id ? held.pot : null;
  const stale = read.status !== "done" && heldPot !== null;
  const reload = () => retryOnce(section, potKey(id));
  if (read.status === "running" && heldPot === null)
    return (
      <PageShell>
        <PageHeader title="Prize" />
        <Skeleton shape="form" label="Loading the prize" />
      </PageShell>
    );
  if ((read.status === "failed" && heldPot === null) || (read.status === "done" && read.value === null))
    return (
      <PageShell>
        <PageHeader title="Prize" />
        {read.status === "failed" ? (
          <Alert variant="destructive" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>This prize could not load.</Alert>
        ) : (
          <>
            <p>{prizeText.missing}</p>
            <p><a className="text-primary underline underline-offset-4" href="/prizes">See open prizes</a></p>
          </>
        )}
      </PageShell>
    );
  const pot = read.status === "done" && read.value !== null ? read.value : heldPot;
  if (pot === null)
    return (
      <PageShell>
        <PageHeader title="Prize" />
        <Skeleton shape="form" label="Loading the prize" />
      </PageShell>
    );
  const session = shown?.view.status === "signedIn" ? shown.view.session : undefined;
  const sponsor = session !== undefined && session.githubId === pot.sponsor.githubId;
  const symbol = symbolOf(pot);
  const funding = fundingText(pot);
  const fundOpen = pot.status === "registered" && pot.vault !== undefined && now < pot.windowEnd;
  const fund = () => {
    const parsed = parseDecimalAmount({ text: amount.trim(), decimals: decimalsOf(pot) });
    if (parsed.kind === "Refused" || wallet === undefined) return setProblem("Enter a positive amount using digits and a decimal point.");
    setProblem("");
    act(fundPot(wallet.id, pot, parsed.amount), (sent) => {
      setNotice(sent.kind === "approval" ? "Approval sent. Fund the prize again once it is confirmed." : "Deposit sent. The prize shows it once the network confirms it.");
      reload();
    });
  };
  return (
    <PageShell>
      <PageHeader title={pot.title} />
      {stale ? (
        <Alert variant="destructive" action={read.status === "failed" ? <Button variant="secondary" onClick={reload}>Try again</Button> : undefined}>
          {read.status === "failed" ? "This prize could not be refreshed. Showing the last loaded prize." : "Refreshing this prize. Showing the last loaded prize."}
        </Alert>
      ) : null}
      <p className="whitespace-pre-line break-words">{pot.description}</p>
      <PrizeFacts pot={pot} now={now} />
      <p className="text-sm text-muted-foreground">Sponsored by @{pot.sponsor.login}</p>
      {funding === undefined ? null : <p>{funding}</p>}
      <section aria-label="Repos" className="flex flex-col gap-2">
        <h2 className={heading}>Repos</h2>
        <ul className="flex flex-col gap-1">
          {pot.repositories.map((repository) => (
            <li key={repository.fullName} className="break-words">
              <a className="text-primary underline underline-offset-4" href={`/projects/${encodeURIComponent(repository.projectId)}`}>{repository.fullName}</a>
              {repository.projectStatus === "paused" ? <> · <span>project paused</span></> : null}
            </li>
          ))}
        </ul>
      </section>
      {pot.status === "registered" && (now >= pot.windowEnd || pot.rule === "split") ? <Settled runtime={runtime} pot={pot} /> : null}
      {fundOpen || sponsor ? (
        <WalletChooser legend="Choose a wallet" wallets={offers.filter((offer) => prizeOffersWallet(NETWORKS[pot.network].family, offer.family, offer.solanaFunding)).map((offer) => ({ id: String(offer.id), name: offer.name, icon: offer.icon }))} address={wallet?.address} disabled={busy} onConnect={(option) => act(connectWallet(Number(option.id), pot), (address) => setWallet({ id: Number(option.id), address }))} />
      ) : null}
      {fundOpen ? (
        <section aria-label="Fund this prize" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <h2 className={heading}>Fund this prize</h2>
          <p className="text-sm text-muted-foreground">{prizeText.depositNote}</p>
          <Field label={`Amount (${symbol})`} error={problem || undefined}>
            <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </Field>
          <div>
            <Button loading={busy} disabled={wallet === undefined} onClick={fund}>Fund this prize</Button>
          </div>
        </section>
      ) : null}
      {sponsor && session !== undefined ? <PrizeSponsorControls section={section} pot={pot} now={now} actor={session.githubId} wallet={wallet} busy={busy} act={act} reload={reload} followMs={followMs} stepWaitMs={stepWaitMs} symbol={symbol} registrationRefusal={registrationRefusal} setRegistrationRefusal={setRegistrationRefusal} /> : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <p role="status">{notice}</p> : null}
    </PageShell>
  );
}

export function PrizePage(props: PageProps) {
  return <PrizeView {...props} followMs={prizeFollowMs} stepWaitMs={prizeStepWaitMs} />;
}
