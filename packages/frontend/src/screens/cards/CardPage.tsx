// spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"; spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"
import { type CardPageFacts, type CardPage as CardPageView, type SavingTry, cardPage, offersCard, offersReplacement } from "@repo/slopbot/client";
import { Alert, Button, Checkbox, ExternalLink, Label, PageHeader, Skeleton } from "@repo/ui";
import { CreditCard } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { retryOnce, useAction, useNow, usePrivateOnce } from "../../app/hooks.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { SignInPanel } from "../../app/SignInPanel.tsx";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { useQuery } from "../points/query.ts";
import { type CardPullView, loadPull, openStripe, pullKey } from "./cards.vibe";
import { price } from "./money.ts";
import { blockedPlace, cardTerms, consentGiven, consentKey, consentTo } from "./terms.ts";
import { pullUrl, utc } from "./text.ts";

export interface CardAddress {
  readonly owner: string;
  readonly repo: string;
  readonly number: string;
}

const starts = { ready: "MayStart", off: "CardsOff", "not-asked": "NotAsked", "terms-changed": "TermsChanged", blocked: "PersonBlocked", "too-many": "TooManyStarts" } as const;
const tries = { open: "TryOpen", saved: "TrySaved", refused: "TryRefused", withdrawn: "TryWithdrawn" } satisfies Readonly<Record<NonNullable<CardPullView["lastTry"]>, SavingTry>>;
const linkClass = "text-primary underline underline-offset-4";

function factsOf(pull: CardPullView, returned: boolean): CardPageFacts {
  return {
    start: starts[pull.status],
    saved: pull.cardSaved,
    held: pull.held,
    lastTry: pull.lastTry === null ? "NeverTried" : tries[pull.lastTry],
    returned,
    sameTerms: pull.termsVersion === cardTerms.version,
    placeBlocked: pull.placeBlocked,
  };
}

function Price({ pull, agreeing = true }: { pull: CardPullView; agreeing?: boolean }) {
  const amount = price(pull.amountMinor);
  return (
    <>
      <li>
        If a maintainer closes it without using it, you pay {!agreeing || amount === cardTerms.amount ? amount : `${amount} for this one, and ${cardTerms.amount} for each later one`}.
        {pull.shared ? " The project gets part of that." : ""}
      </li>
      {pull.record === null ? null : (
        <li>
          Merged {pull.record.merged} of the last {pull.record.decided} pull requests that needed a card.
        </li>
      )}
    </>
  );
}

function Rule({ pull }: { pull: CardPullView }) {
  const now = useNow();
  const closesAt = pull.closesAt !== null && Date.parse(pull.closesAt) > now ? pull.closesAt : null;
  return (
    <div className="flex flex-col gap-4">
      <p>
        This project asks new contributors to save a card before a maintainer reviews their work.{" "}
        {closesAt === null ? "If this pull request closed for lack of a card, saving one reopens it." : `Save one by ${utc(closesAt)}, or the pull request closes. You can come back later.`}
      </p>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        <li>You pay nothing if your work is merged or used.</li>
        <Price pull={pull} />
        <li>Slopbot says so on the pull request {cardTerms.noticeDays} days before any charge. The maintainer can waive it.</li>
        <li>Keep the card saved until your work is decided. If you remove it, Slopbot asks for one again and you have a new 24 hours.</li>
        <li>Saving a card also brings back your other pull requests that closed for lack of one.</li>
      </ul>
      <p className="text-sm text-muted-foreground">
        {cardTerms.billing} Stripe keeps your card details. Slop Cash never sees them.{" "}
        <a className={linkClass} href={cardTerms.page}>
          Read the card terms
        </a>
      </p>
    </div>
  );
}

function AgreeForm({ runtime, actor, repository, number, askedMinor }: { runtime: PageRuntime; actor: string; repository: string; number: number; askedMinor: number }) {
  const id = useId();
  const [agreedFor, setAgreedFor] = useState<string | null>(null);
  const [missingFor, setMissingFor] = useState<string | null>(null);
  const agreed = consentGiven(agreedFor, repository, number, askedMinor);
  const missing = missingFor === consentKey(repository, number, askedMinor);
  const { busy, error, act } = useAction(runtime, "Stripe did not answer. Try again in a few minutes.");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMissingFor(agreed ? null : consentKey(repository, number, askedMinor));
    if (agreed) act(openStripe(actor, repository, number), (url) => location.assign(url));
  };
  return (
    <form className="flex flex-col items-start gap-4 rounded-lg border border-border bg-card p-4" onSubmit={submit}>
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          className="mt-0.5"
          checked={agreed}
          invalid={missing}
          aria-describedby={missing ? `${id}-missing` : undefined}
          onCheckedChange={(next) => {
            setAgreedFor(next === true ? consentKey(repository, number, askedMinor) : null);
            setMissingFor(null);
          }}
        />
        <Label htmlFor={id} className="leading-prose">
          <span>
            {consentTo(askedMinor)} I accept the{" "}
            <a className={linkClass} href={cardTerms.page}>
              card terms
            </a>
            .
          </span>
        </Label>
      </div>
      {missing ? (
        <p id={`${id}-missing`} role="alert" className="text-sm text-destructive">
          Tick the box to continue.
        </p>
      ) : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Button type="submit" loading={busy} className="max-w-full whitespace-normal">
        Continue to Stripe
      </Button>
    </form>
  );
}

function Replace({ pull, children }: { pull: CardPullView; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button variant="outline" className="self-start" onClick={() => setOpen(true)}>
        Replace card
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p>Your saved card stays until the new one is saved. Then we remove the old one.</p>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        <Price pull={pull} />
      </ul>
      {children}
    </div>
  );
}

function Held() {
  return (
    <p>
      This account can&apos;t save a card right now. A card was refused, a charge was disputed, or a card was removed after a rejection, before the charge. Email{" "}
      <a className={linkClass} href={`mailto:${cardTerms.help}`}>
        {cardTerms.help}
      </a>{" "}
      and we&apos;ll sort it out.
    </p>
  );
}

function Again({ children, label, onAgain }: { children: ReactNode; label: string; onAgain: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <p role="status">{children}</p>
      <Button variant="outline" onClick={onAgain}>
        {label}
      </Button>
    </div>
  );
}

function PullBody({ view, pull, login, onAgain }: { view: CardPageView; pull: CardPullView; login: string; onAgain: () => void }) {
  switch (view) {
    case "PageNotOn":
      return <p>Saving a card is not on yet. You don&apos;t need to do anything.</p>;
    case "PageNotAsked":
      return <p>There is nothing to save here for @{login}. Either another GitHub account opened this pull request, a maintainer already decided it, or Slopbot did not ask for a card.</p>;
    case "PageHeld":
      return <Held />;
    case "PageSaved":
      return (
        <div className="flex flex-col gap-4">
          <p role="status" className="font-medium">
            Your card is saved.
          </p>
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li>You pay nothing if your work is merged or used.</li>
            <Price pull={pull} agreeing={false} />
          </ul>
          <p>If this pull request or another of yours closed for lack of a card, Slopbot reopens it within a few minutes.</p>
          <p>
            <a className={linkClass} href="/account#saved-card">
              See or remove your card in Settings
            </a>
          </p>
        </div>
      );
    case "PageStillChecking":
      return (
        <Again label="Check again" onAgain={onAgain}>
          Stripe has not told us about your card yet. This usually takes a few seconds.
        </Again>
      );
    case "PageTermsMoved":
      return (
        <Again label="Reload" onAgain={() => location.reload()}>
          The terms changed since this page opened. Reload it to read them.
        </Again>
      );
    case "PageTooMany":
      return <p>You opened Stripe&apos;s page too many times today. Try again tomorrow.</p>;
    case "PagePlaceBlocked":
      return <p>{blockedPlace}</p>;
    case "PageCardRefused":
    case "PageAgree":
      return <Rule pull={pull} />;
    default: {
      const _exhaustive: never = view;
      return _exhaustive;
    }
  }
}

function SignedIn({ runtime, actor, login, address }: { runtime: PageRuntime; actor: string; login: string; address: CardAddress }) {
  const returned = useQuery().params.get("card");
  const { owner, repo, number } = address;
  const key = pullKey(actor, `${owner}/${repo}/${number}`);
  const read = usePrivateOnce(runtime, key, () => loadPull(actor, owner, repo, number));
  const again = () => retryOnce(runtime, key);
  if (read.status === "running") return <Skeleton shape="form" count={2} label="Checking this pull request" />;
  if (read.status === "failed") {
    return (
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={again}>Retry</Button>}>
        {read.message}
      </Alert>
    );
  }
  if (!read.value.on) return <p>Saving a card is not on yet. You don&apos;t need to do anything.</p>;
  const pull = read.value;
  const facts = factsOf(pull, returned === "saved");
  const view = cardPage(facts);
  const form = pull.repository === null ? null : <AgreeForm runtime={runtime} actor={actor} repository={pull.repository} number={Number(number)} askedMinor={pull.amountMinor} />;
  return (
    <div className="flex flex-col gap-6">
      {pull.testMode ? <Alert variant="info">Test mode. No real money moves.</Alert> : null}
      {view === "PageCardRefused" ? <Alert variant="warn">That card can&apos;t be used here. One card works for up to three GitHub accounts. US sanctions law stops us from taking a card issued in Cuba, Iran, North Korea or Syria. Try another card.</Alert> : null}
      {view === "PageSaved" && returned === "saved" && pull.lastTry === "refused" ? <Alert variant="warn">That card can&apos;t be used here. Your earlier card is still saved. One card works for up to three GitHub accounts. US sanctions law stops us from taking a card issued in Cuba, Iran, North Korea or Syria.</Alert> : null}
      {view === "PageAgree" && returned === "back" ? <Alert>You left Stripe without saving a card.</Alert> : null}
      <PullBody view={view} pull={pull} login={login} onAgain={again} />
      {offersCard(view) ? form : null}
      {offersReplacement(facts) && form !== null ? <Replace pull={pull}>{form}</Replace> : null}
    </div>
  );
}

export function CardPage({ runtime, address }: { runtime: PageRuntime; address: CardAddress }) {
  const shown = useSession(runtime);
  const back = useQuery().params.get("card") === "saved";
  const { owner, repo, number } = address;
  const name = `${owner}/${repo}#${number}`;
  const view = shown?.view;
  return (
    <PageShell width="md" gap="6">
      <PageHeader title="Save a card for your pull request" icon={<CreditCard className="size-6 text-primary" />} />
      <p>
        <ExternalLink href={pullUrl(`${owner}/${repo}`, Number(number))} className={`${linkClass} wrap-anywhere`}>
          {name}
        </ExternalLink>
      </p>
      {shown === undefined || view === undefined || view.status === "checking" ? (
        <Skeleton label="Checking sign-in" className="h-12 w-52" />
      ) : view.status !== "signedIn" ? (
        <SignInPanel view={view} href={loginHrefFor(shown, `/slopbot/card/${owner}/${repo}/${number}${back ? "?card=saved" : ""}`)} purpose={back ? "Your sign-in ran out while you were at Stripe. Sign in again to see if your card was saved." : "Sign in with the GitHub account that opened the pull request."} />
      ) : view.session.wallet === true ? (
        <p>Sign in with the GitHub account that opened the pull request.</p>
      ) : (
        <SignedIn key={view.session.githubId} runtime={runtime} actor={view.session.githubId} login={view.session.githubLogin} address={address} />
      )}
    </PageShell>
  );
}
