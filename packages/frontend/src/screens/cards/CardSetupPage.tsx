// spec/frontend/feePages.md, "The setup page says which payouts have not started"; spec/slopbot/cardPages.md, "A named payee opens setup without write access, and sees only their own step"; spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"; spec/slopbot/cardPages.md, "Setup shows whether a repository earns, and its admin turns the share on"; spec/fees/projectPayments.md, "A project sees what it was paid and when, once a payment is paid"; spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"; spec/slopbot/cardPages.md, "Setup offers Sloperator once the gate is on, and says what a close costs"; spec/slopbot/cardPages.md, "Setup asks for Slopbot only where it is missing"; spec/slopbot/cardPages.md, "Setup opens on what the maintainer came for, and ends with what they can fund"
import { parseRepoInput, repoInputRule } from "@repo/backend/client";
import { Address, Alert, Button, ExternalLink, Field, Input, ListItem, PageHeader, Skeleton } from "@repo/ui";
import type { Effect } from "effect";
import { ShieldCheck } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { retryOnce, useAction, usePrivateOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime, PageServices } from "../../app/runtime.vibe";
import { SignInPanel } from "../../app/SignInPanel.tsx";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { transactionUrl } from "../../kernels/explorers.ts";
import type { SessionView } from "../../session/session.vibe";
import { useQuery, writeQuery } from "../points/query.ts";
import { RepositoryPicker } from "../setup/proposal/RepositoryPicker.tsx";
import { type CardPayeeOnlyView, type CardRepositoryView, acceptShare, loadSetup, namePayee, setWallet, setupKey, switchCards, trustPerson, untrustPerson, waivePull } from "./cards.vibe";
import { DepositChoice } from "./DepositChoice.tsx";
import { PrivateReportSwitch } from "./PrivateReportSwitch.tsx";
import { InstallSlopbot, SlopbotStatus } from "./SlopbotStatus.tsx";
import { depositTerms } from "./deposits.ts";
import { OnHold, PayeeForm, PayeeStep, PayoutFacts, TermsBox } from "./PayeePanel.tsx";
import { dollars } from "./money.ts";
import { cardTerms, maintainerTerms } from "./terms.ts";
import { notStartedWords, pullUrl, pullWord, utc } from "./text.ts";

export const CARD_SETUP_PAGE = "/slopbot/setup";

const sloperatorUrl = "https://slop.cash/go/slopbot-setup/sloperator";
const heading = "text-xl font-semibold text-foreground";
const panel = "flex flex-col gap-4 rounded-lg border border-border bg-card p-4";
const linkClass = "text-primary underline underline-offset-4";

interface Shared {
  readonly runtime: PageRuntime;
  readonly actor: string;
  readonly view: CardRepositoryView;
  readonly busy: boolean;
  readonly save: (work: Effect.Effect<CardRepositoryView, { readonly message: string }, PageServices>, said: string, then?: () => void, spot?: Spot) => void;
}

type Spot = "page" | "wallet" | "clearWallet";

interface WalletAnswer {
  readonly notice: string;
  readonly refused: string;
  readonly notCleared: string;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className={heading}>{title}</h2>
      {children}
    </section>
  );
}

function Gate({ actor, view, busy, save }: Shared) {
  const { enabled, repository, enabledSince } = view;
  const [chosen, setChosen] = useState<boolean>();
  const stored = view.depositsOff !== true;
  const offered = enabled ? stored : chosen ?? stored;
  const choose = (next: boolean) => {
    if (!enabled) return setChosen(next);
    save(switchCards(actor, repository, true, !next), next ? "New contributors can pay a deposit instead." : "Cards only. New requests don't offer a deposit.");
  };
  return (
    <Section title="Ask new contributors for a card">
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-56">
            {enabled ? `On${enabledSince === null ? "" : ` since ${utc(enabledSince)}`}. Pull requests opened before that are never asked.` : "Off. Nobody is asked for a card on this repository."}
          </p>
          <Button variant={enabled ? "outline" : "primary"} loading={busy} onClick={() => save(enabled ? switchCards(actor, repository, false) : switchCards(actor, repository, true, !offered), enabled ? "Turned off. Nothing more is asked or charged here." : "Turned on for new pull requests.")}>
            {enabled ? "Turn off" : "Turn on"}
          </Button>
        </div>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          <li>Slopbot asks a new contributor to save a card and closes the pull request after 24 hours without one. Saving a card reopens it.</li>
          <li>They pay nothing if you merge or use the work, and {cardTerms.amount} if you close it without using it. {cardTerms.payer}, which provides this service, makes the charge.</li>
          {view.deposits?.offered && offered ? (
            <li>
              They can pay a refundable {depositTerms.price} deposit in USDC or USDG instead. It goes back if you merge or use the work, and is kept {depositTerms.noticeDays} days after the notice if you reject it. Slop Cash provides it.
            </li>
          ) : null}
          <li>People with write access, bots, anyone with a merged pull request here and people you trust are never asked.</li>
          <li>Slopbot gives {cardTerms.noticeDays} days&apos; notice before a charge. You can waive it at any time.</li>
        </ul>
        {view.deposits?.offered ? <DepositChoice offered={offered} busy={busy} onChange={choose} /> : null}
        <Alert variant="warn" announcement="Silent">
          If a job closes old pull requests, run it as a bot. A job that uses a person&apos;s own token looks like that person rejecting the work.
        </Alert>
      </div>
    </Section>
  );
}

function OfferShare({ actor, view, busy, save }: Shared) {
  const [agreed, setAgreed] = useState(false);
  const [missing, setMissing] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMissing(!agreed);
    if (agreed) save(acceptShare(actor, view.repository), "The share is on for new pull requests.");
  };
  return (
    <form className="flex flex-col items-start gap-4" onSubmit={submit}>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
        <li>
          Your project gets {maintainerTerms.percent}% of each {cardTerms.amount} charge after Stripe&apos;s fee, up to {dollars(maintainerTerms.monthlyCap)} a month.
        </li>
        <li>Each share waits {maintainerTerms.waitDays} days. A refund or a dispute cancels it.</li>
        <li>Slopbot tells the contributor that the project gets part.</li>
        <li>Someone with admin access has to turn this on.</li>
      </ul>
      <TermsBox
        agreed={agreed}
        missing={missing}
        onChange={(next) => {
          setAgreed(next);
          setMissing(false);
        }}
      />
      <Button type="submit" loading={busy}>
        Start earning
      </Button>
    </form>
  );
}

function ShareStatus(shared: Shared) {
  const { status } = shared.view.earning;
  switch (status) {
    case "earns":
      return <p>The share is on. New contributors are told that the project gets part of what they pay.</p>;
    case "not-opted-in":
      return <OfferShare {...shared} />;
    case "too-new":
    case "too-few-people":
      return <p>This repository can&apos;t earn yet. It needs to be at least 6 months old, with merged work from 3 outside people. Slopbot still works here for free.</p>;
    case "unknown":
      return <p>We haven&apos;t finished checking this repository on GitHub. Reload the page in a few minutes.</p>;
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

function NewTerms({ actor, view, busy, save }: Shared) {
  if (view.earning.oldTerms !== true) return null;
  return (
    <div role="group" aria-label="New maintainer terms" className="flex flex-col items-start gap-3 border-t border-border pt-4">
      <h3 className="font-semibold">The maintainer terms changed</h3>
      <p>
        Read the{" "}
        <a className={linkClass} href={maintainerTerms.page}>
          new terms
        </a>
        , then accept them for this repository. Someone with admin access has to do this. Until then, new deposits bring the project no part.
      </p>
      <Button size="sm" loading={busy} onClick={() => save(acceptShare(actor, view.repository), "The new terms are accepted.")}>
        Accept the new terms
      </Button>
    </div>
  );
}

export function takeOverOffered(earning: { readonly status: string; readonly oldTerms?: boolean; readonly waitingMinor: number; readonly readyMinor: number }, depositsTotalMinor: number): boolean {
  return earning.status === "earns" && earning.oldTerms !== true && earning.waitingMinor + earning.readyMinor + depositsTotalMinor > 0;
}

function TakeOver({ actor, view, busy, save }: Shared) {
  if (!takeOverOffered(view.earning, view.deposits?.totalMinor ?? 0)) return null;
  return (
    <div role="group" aria-label="Take over the share" className="flex flex-col items-start gap-3 border-t border-border pt-4 text-sm">
      <p>
        If the person who turned the share on no longer looks after this project, someone else with admin access can take it over. Payouts that wait can depend on that person. Doing this accepts the{" "}
        <a className={linkClass} href={maintainerTerms.page}>
          maintainer terms
        </a>{" "}
        for this repository.
      </p>
      <Button variant="outline" size="sm" loading={busy} onClick={() => save(acceptShare(actor, view.repository), "The share is in your name now. Save the wallet again and name the payee again if you have them, so they are in your name too. A wallet you save again is paid after 7 days.")}>
        Take over the share
      </Button>
    </div>
  );
}

function Payouts({ runtime, actor, view, busy, save }: Shared) {
  const { earning, payouts, repository } = view;
  if (payouts === undefined || (earning.status === "not-opted-in" && payouts.payee === null && payouts.last === null)) return null;
  const { payee } = payouts;
  return (
    <>
      <PayoutFacts payouts={payouts} />
      <PayeeStep
        runtime={runtime}
        actor={actor}
        repository={repository}
        payouts={payouts}
        actions={
          payee === null ? null : (
            <>
              {payouts.waitsFor === "admin" ? (
                <Button size="sm" disabled={busy} onClick={() => save(namePayee(actor, repository, payee.login, { confirm: true }), `${payee.login} is confirmed.`)}>
                  Confirm {payee.login}
                </Button>
              ) : null}
              <Button variant="outline" size="sm" aria-label={`Stop paying ${payee.login}`} disabled={busy} onClick={() => save(namePayee(actor, repository, null), "Nobody is named now. The project's part is kept until someone is.")}>
                Remove
              </Button>
            </>
          )
        }
      >
        {earning.status === "not-opted-in" ? null : <PayeeForm named={payee !== null} busy={busy} oldTerms={earning.oldTerms === true} onName={(login, done) => save(namePayee(actor, repository, login, { accepts: earning.oldTerms === true }), `${login.replace(/^@/u, "")} is named. They add their bank details from this page.`, done)} />}
      </PayeeStep>
    </>
  );
}

function PaymentsNote({ started, deposits, only }: { started: boolean; deposits: boolean; only: boolean }) {
  return (
    <p className="text-sm text-muted-foreground">
      {started ? null : `${notStartedWords("cards", started, deposits)} Until they do, we record your project's shares. `}
      At first, we {started ? "pay" : "plan to pay"} people and companies in the United States, Canada, the United Kingdom, the European Economic Area and Switzerland.{" "}
      {only ? "If you did not expect this, ask a maintainer of the repository. " : null}
      <a className={linkClass} href={maintainerTerms.page}>
        Read the maintainer terms
      </a>
    </p>
  );
}

function OnlyPayee({ runtime, actor, view }: { runtime: PageRuntime; actor: string; view: CardPayeeOnlyView }) {
  const { payouts, repository } = view;
  return (
    <Section title={`You are named to be paid for ${repository}`}>
      <div className={panel}>
        <p className="font-medium">{dollars(payouts.readyMinor)} ready</p>
        <PayoutFacts payouts={payouts} />
        <PayeeStep runtime={runtime} actor={actor} repository={repository} payouts={payouts} />
        <PaymentsNote started={payouts.started} deposits={view.depositPayoutsStarted} only />
      </div>
    </Section>
  );
}

function Share(shared: Shared) {
  const { status, waitingMinor, readyMinor, monthMinor, pausedUntil } = shared.view.earning;
  return (
    <Section title="Get paid for rejected pull requests">
      <div className={panel}>
        {status === "earns" || waitingMinor + readyMinor > 0 ? (
          <ul className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
            <li>{dollars(waitingMinor)} waiting</li>
            <li>{dollars(readyMinor)} ready</li>
            <li>
              {dollars(monthMinor)} of {dollars(maintainerTerms.monthlyCap)} this month
            </li>
          </ul>
        ) : null}
        {pausedUntil === null ? null : (
          <Alert variant="warn" announcement="Silent">
            New shares are paused after two disputed charges. Email{" "}
            <a className={linkClass} href={`mailto:${cardTerms.help}`}>
              {cardTerms.help}
            </a>
            . The pause ends by itself on {utc(pausedUntil)}.
          </Alert>
        )}
        <ShareStatus {...shared} />
        <NewTerms {...shared} />
        <TakeOver {...shared} />
        <Payouts {...shared} />
        <PaymentsNote started={shared.view.payouts?.started === true} deposits={shared.view.deposits?.payoutsStarted === true} only={false} />
      </div>
    </Section>
  );
}

const microPerSlop = 1_000_000;
const paymentNetworks = { "base-mainnet": "USDC on Base", "robinhood-mainnet": "USDG on Robinhood Chain" } as const;

function Payments({ payments }: { readonly payments: NonNullable<CardRepositoryView["deposits"]>["payments"] }) {
  return (
    <div className="flex w-full flex-col gap-2">
      <h3 className="font-medium">Paid to your project</h3>
      <ul>
        {payments.map((payment) => (
          <ListItem
            key={payment.transaction}
            title={payment.slopMicro === null ? `${dollars(payment.amountMinor)} in ${paymentNetworks[payment.network]}` : `${(payment.slopMicro / microPerSlop).toLocaleString("en-US")} SLOP on Robinhood Chain`}
            detail={`Sent ${utc(payment.sentAt)}`}
            actions={
              <ExternalLink className={linkClass} href={transactionUrl(payment.network, payment.transaction) ?? ""} label={`Transaction for ${dollars(payment.amountMinor)} sent ${utc(payment.sentAt)}`}>
                See the transaction
              </ExternalLink>
            }
          />
        ))}
      </ul>
    </div>
  );
}

function ProjectWallet({ actor, view, busy, save, answer }: Shared & { readonly answer: WalletAnswer }) {
  const [address, setAddress] = useState("");
  const deposits = view.deposits;
  if (!deposits?.offered || ((view.earning.status !== "earns" || view.depositsOff === true) && deposits.wallet === null && deposits.totalMinor === 0 && !deposits.waiting && deposits.payments.length === 0)) return null;
  const { wallet, monthMinor, totalMinor, payoutsStarted, payments } = deposits;
  const shareOn = view.earning.status === "earns";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const typed = address.trim();
    if (typed !== "") save(setWallet(actor, view.repository, typed), "The wallet is saved. It applies to new requests only.", () => setAddress(""), "wallet");
  };
  return (
    <Section title="Project wallet for deposits">
      <div className={panel}>
        {shareOn ? (
          <p>
            When a deposit is kept, Slop Cash keeps it and {payoutsStarted ? "pays" : "plans to pay"} your project {depositTerms.projectPart} of it, each month, from its own money to this wallet. {payoutsStarted ? "A part is paid in the month after its deposit was kept." : notStartedWords("deposits", payoutsStarted, view.payouts?.started === true)} New requests stop offering your project a part at about {depositTerms.monthlyLimit} a month.
          </p>
        ) : (
          <p>The share is not on, so new requests give your project nothing{wallet === null ? "" : " and don't use this wallet"}. Requests that already offered a part keep it.</p>
        )}
        {deposits.onHold ? <OnHold /> : null}
        <ul className="flex flex-wrap gap-x-6 gap-y-2 font-medium">
          <li>{dollars(monthMinor)} this month</li>
          <li>{dollars(totalMinor)} in total</li>
        </ul>
        {wallet === null ? (
          <p>No wallet is set, so a kept deposit goes to Slop Cash and your project gets nothing.</p>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <Address value={wallet} label="Project wallet" className="max-w-full" />
            <Button variant="outline" size="sm" disabled={busy} onClick={() => save(setWallet(actor, view.repository, null), "The wallet is cleared. New requests give your project nothing.", undefined, "clearWallet")}>
              Clear wallet
            </Button>
            {answer.notCleared ? <p role="alert" className="text-sm text-destructive">{answer.notCleared}</p> : null}
          </div>
        )}
        {shareOn ? (
          <form className="flex flex-col items-start gap-3" onSubmit={submit}>
            <Field
              label={wallet === null ? "Wallet address" : "New wallet address"}
              hint="Copy it from your wallet, with its capital letters. This one address receives on both chains, so it must accept USDC on Base and USDG on Robinhood Chain."
              className="w-full max-w-lg"
              error={answer.refused ? <span role="alert">{answer.refused}</span> : undefined}
            >
              <Input value={address} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={64} required onChange={(event) => setAddress(event.currentTarget.value)} />
            </Field>
            <Button type="submit" size="sm" loading={busy}>
              {wallet === null ? "Save wallet" : "Change wallet"}
            </Button>
          </form>
        ) : null}
        {payments.length > 0 ? <Payments payments={payments} /> : null}
        <div aria-live="polite" className="contents">
          {answer.notice ? <p role="status" className="font-medium">{answer.notice}</p> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          Check the address twice. Money sent to a wrong one can&apos;t be brought back. A change applies to new requests only.{" "}
          <a className={linkClass} href={maintainerTerms.page}>
            Read the maintainer terms
          </a>
        </p>
      </div>
    </Section>
  );
}

function Sloperator({ view }: { readonly view: CardRepositoryView }) {
  if (!view.enabled) return null;
  return (
    <Section title="Get help reviewing">
      <div className={panel}>
        <p>Slopbot brings pull requests in. Sloperator, our app for macOS and Linux, can review, fix, merge or close them for you, under your own rules and with your own AI subscription.</p>
        <p className="text-sm text-muted-foreground">
          If it closes a pull request from your account, that counts as you rejecting it, and the contributor may pay. You can waive it at any time.
        </p>
        <p>
          <ExternalLink className={linkClass} href={sloperatorUrl}>
            Get Sloperator
          </ExternalLink>
        </p>
      </div>
    </Section>
  );
}

function Trusted({ actor, view, busy, save }: Shared) {
  const [login, setLogin] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const typed = login.trim();
    if (typed !== "") save(trustPerson(actor, view.repository, typed), `${typed.replace(/^@/u, "")} is trusted here.`, () => setLogin(""));
  };
  return (
    <Section title="People you trust">
      <div className={panel}>
        <p>Slopbot never asks these people for a card on this repository.</p>
        {view.trusted.length > 0 ? (
          <ul>
            {view.trusted.map((person) => {
              const name = person.login ?? `GitHub account ${String(person.githubId)}`;
              return (
                <ListItem
                  key={person.githubId}
                  title={name}
                  detail={`Added ${utc(person.addedAt)}`}
                  actions={
                    <Button variant="outline" size="sm" aria-label={`Remove ${name}`} disabled={busy} onClick={() => save(untrustPerson(actor, view.repository, person.githubId), `${name} is no longer trusted here.`)}>
                      Remove
                    </Button>
                  }
                />
              );
            })}
          </ul>
        ) : null}
        <form className="flex flex-col items-start gap-3" onSubmit={submit}>
          <Field label="GitHub login" className="w-full max-w-md">
            <Input value={login} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} required onChange={(event) => setLogin(event.currentTarget.value)} />
          </Field>
          <Button type="submit" size="sm" loading={busy}>
            Trust this person
          </Button>
        </form>
      </div>
    </Section>
  );
}

function Pulls({ actor, view, busy, save }: Shared) {
  return (
    <Section title="Recent pull requests">
      {view.pulls.length === 0 ? (
        <p>Slopbot has not asked anyone for a card here yet.</p>
      ) : (
        <ul>
          {view.pulls.map((pull) => (
            <ListItem
              key={pull.number}
              title={
                <ExternalLink href={pullUrl(view.repository, pull.number)} className={linkClass}>
                  #{pull.number} by {pull.login}
                </ExternalLink>
              }
              detail={pullWord(pull)}
              actions={
                pull.mayWaive ? (
                  <Button variant="outline" size="sm" aria-label={`Waive #${String(pull.number)}`} disabled={busy} onClick={() => save(waivePull(actor, view.repository, pull.number), pull.deposit === "held" ? `Waived #${String(pull.number)}. Its deposit goes back.` : `Waived #${String(pull.number)}. Nothing is charged for it, and a charge already made is refunded.`)}>
                    Waive
                  </Button>
                ) : undefined
              }
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

function Repository({ runtime, actor, repository }: { runtime: PageRuntime; actor: string; repository: string }) {
  const key = setupKey(actor, repository);
  const read = usePrivateOnce(runtime, key, () => loadSetup(actor, repository));
  const [changed, setChanged] = useState<CardRepositoryView>();
  const { busy, error, notice, setNotice, act } = useAction(runtime, "That was not saved. Try again.");
  const [spot, setSpot] = useState<Spot>("page");
  const save: Shared["save"] = (work, said, then, from = "page") => {
    setSpot(from);
    act(work, (view) => {
      setChanged(view);
      setNotice(view.told ? said : `${said} Slopbot could not update the pull request on GitHub yet. Comment /slopbot waive there to have it say so.`);
      then?.();
    });
  };
  if (read.status === "running") return <Skeleton shape="form" count={3} label="Checking your access" />;
  if (read.status === "failed") {
    return (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
        {read.message}
      </Alert>
    );
  }
  if (!read.value.on) return <p>The card gate is not on yet. Nothing changes on your repository.</p>;
  if ("payeeOnly" in read.value) return <OnlyPayee runtime={runtime} actor={actor} view={read.value} />;
  const shared: Shared = { runtime, actor, view: changed ?? read.value, busy, save };
  return (
    <div className="flex flex-col gap-8">
      <div aria-live="polite" className="contents">
        {notice && spot === "page" ? <p role="status" className="font-medium">{notice}</p> : null}
      </div>
      {error && spot === "page" ? <Alert variant="destructive">{error}</Alert> : null}
      {shared.view.testMode ? <Alert variant="info">Test mode. No real money moves.</Alert> : null}
      <Gate {...shared} />
      <Share {...shared} />
      <ProjectWallet {...shared} answer={{ notice: spot === "page" ? "" : notice, refused: spot === "wallet" ? error : "", notCleared: spot === "clearWallet" ? error : "" }} />
      <Sloperator view={shared.view} />
      <Trusted {...shared} />
      <Pulls {...shared} />
    </div>
  );
}

function Fund({ repository }: { readonly repository: string }) {
  const list = `/projects/new?repo=${encodeURIComponent(repository)}`;
  return (
    <Section title="Want more people? Put up money">
      <div className={panel}>
        <p>A project with money behind it shows on the slop.cash home page and in the list contributors&apos; agents read. Listing is free.</p>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <a className={linkClass} href={list}>Monthly pool</a>: an amount you set, split among the people whose work you merge.
          </li>
          <li>
            <a className={linkClass} href="/prizes">Prize</a>: a fixed amount over set dates. The repository has to be listed first.
          </li>
          <li>
            <a className={linkClass} href={list}>Security rewards</a>: pay for serious findings. List the repository, then set the reward on its page.
          </li>
        </ul>
        <p className="text-sm text-muted-foreground">Listing starts with an automatic safety check. Once listed, you set the pull request fee and private reports on your project&apos;s own page.</p>
      </div>
    </Section>
  );
}

const focusOnMount = (node: HTMLDivElement | null) => node?.focus();

function CardsLater({ children }: { readonly children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (open) return <div ref={focusOnMount} tabIndex={-1} className="outline-none">{children}</div>;
  return (
    <Section title="Ask new contributors for a card">
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-56">
            Slopbot can also ask a new contributor to save a card. They pay nothing if you merge or use the work, and {cardTerms.amount} if you close it without using it.
          </p>
          <Button variant="outline" onClick={() => setOpen(true)}>
            See card setup
          </Button>
        </div>
      </div>
    </Section>
  );
}

function SignedIn({ runtime, actor, session, loginHref }: { runtime: PageRuntime; actor: string; session: SessionView; loginHref: string }) {
  const { params } = useQuery();
  const open = params.get("repo") ?? "";
  const [selected, setSelected] = useState(open);
  const [invalid, setInvalid] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const path = parseRepoInput(selected);
    setInvalid(path === undefined);
    if (path !== undefined) writeQuery({ repo: path });
  };
  const path = parseRepoInput(open);
  const cameForReports = params.get("for") === "reports";
  const gate = path === undefined ? null : <Repository key={path.toLowerCase()} runtime={runtime} actor={actor} repository={path} />;
  const cards = path !== undefined && cameForReports ? <CardsLater key={`later:${path.toLowerCase()}`}>{gate}</CardsLater> : gate;
  const reports = path === undefined ? null : <PrivateReportSwitch key={`reports:${path.toLowerCase()}`} runtime={runtime} actor={actor} repository={path} />;
  return (
    <div className="flex flex-col gap-8">
      <form className="flex flex-col items-start gap-3" onSubmit={submit}>
        <div className="w-full max-w-lg">
          <RepositoryPicker runtime={runtime} session={session} loginHref={loginHref} selected={selected} onChoose={setSelected} {...(invalid ? { error: repoInputRule } : {})} />
        </div>
        <Button type="submit">Open repository</Button>
        {path === undefined ? null : <SlopbotStatus key={path.toLowerCase()} runtime={runtime} actor={actor} repository={path} />}
      </form>
      {path === undefined ? null : (
        <>
          {cameForReports ? [reports, cards] : [cards, reports]}
          <Fund repository={path} />
        </>
      )}
    </div>
  );
}

export function CardSetupPage({ runtime }: { runtime: PageRuntime }) {
  const shown = useSession(runtime);
  const { params } = useQuery();
  const view = shown?.view;
  const kept = ["for", "repo"].flatMap((name) => {
    const value = params.get(name);
    return value === null ? [] : [`${name}=${encodeURIComponent(value)}`];
  });
  const here = kept.length === 0 ? CARD_SETUP_PAGE : `${CARD_SETUP_PAGE}?${kept.join("&")}`;
  const opened = view?.status === "signedIn" && view.session.wallet !== true && parseRepoInput(params.get("repo") ?? "") !== undefined;
  return (
    <PageShell width="md" gap="8">
      <PageHeader title="Set up your repository" icon={<ShieldCheck className="size-6 text-primary" />} />
      <div className="flex flex-col gap-3">
        {opened ? null : <p><InstallSlopbot /></p>}
        <p>Pick a public repository and turn on what you want: a card from new contributors, private security reports, or both. It is free for you, and nothing is on until you turn it on.</p>
      </div>
      {shown === undefined || view === undefined || view.status === "checking" ? (
        <Skeleton label="Checking sign-in" className="h-12 w-52" />
      ) : view.status !== "signedIn" ? (
        <SignInPanel view={view} href={loginHrefFor(shown, here)} purpose="Sign in with GitHub to set up a repository." />
      ) : view.session.wallet === true ? (
        <p>Sign in with GitHub to set up a repository.</p>
      ) : (
        <SignedIn key={view.session.githubId} runtime={runtime} actor={view.session.githubId} session={view} loginHref={loginHrefFor(shown, here)} />
      )}
    </PageShell>
  );
}
