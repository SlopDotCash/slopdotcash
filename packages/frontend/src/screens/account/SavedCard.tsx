// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import { Alert, Button, ConfirmDialog, ExternalLink, ListItem, useConfirmation } from "@repo/ui";
import type { ReactNode } from "react";
import { useState } from "react";
import { retryOnce, run, useAction, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type SavedCardView, askForRefund, loadSavedCard, removeSavedCard, savedCardKey } from "../cards/cards.vibe";
import { dollars } from "../cards/money.ts";
import { cardTerms } from "../cards/terms.ts";
import { chargeWords, pullUrl, refundWords, utc } from "../cards/text.ts";

const linkClass = "text-primary underline underline-offset-4 wrap-anywhere";

function PullLink({ repository, number }: { repository: string | null; number: number }) {
  if (repository === null) return <>Pull request #{number}</>;
  return (
    <ExternalLink href={pullUrl(repository, number)} className={linkClass}>
      {repository}#{number}
    </ExternalLink>
  );
}

function cardWords(card: SavedCardView["card"]): string {
  if (card === null) return "No card is saved. Slopbot asks for one when a project needs it.";
  switch (card.state) {
    case "active":
      return `A card is saved with Stripe since ${utc(card.agreedAt)}.`;
    case "removed":
      return "No card is saved now. Your last one can't be charged.";
    case "failed":
    case "blocked":
      return `You can't use cards with Slopbot right now. A card was refused, a charge was disputed, or a card was removed after a rejection, before the charge. Email ${cardTerms.help} and we'll sort it out.`;
    default: {
      const _exhaustive: never = card.state;
      return _exhaustive;
    }
  }
}

function RemoveCard({ runtime, githubId, notices, onRemoved }: { runtime: PageRuntime; githubId: string; notices: number; onRemoved: () => void }) {
  const [state, send] = useConfirmation();
  const [reason, setReason] = useState("");
  const confirm = async () => {
    const done = await run(runtime, removeSavedCard(githubId), "The card was not removed. Try again.");
    if (!done.ok) setReason(done.message);
    send({ type: "finish", succeeded: done.ok });
    if (done.ok) onRemoved();
  };
  return (
    <ConfirmDialog
      state={state}
      onSend={(event) => {
        send(event);
        if (event.type === "confirm") void confirm();
      }}
      title="Remove your card?"
      confirmLabel="Remove card"
      cancelLabel="Keep card"
      destructive
      reason={reason}
      trigger={
        <Button variant="outline" size="sm">
          Remove card
        </Button>
      }
    >
      <p>
        {notices > 0
          ? `You have ${notices === 1 ? "a pull request" : `${String(notices)} pull requests`} in a ${String(cardTerms.noticeDays)}-day notice. If you remove your card now, you can't use cards with Slopbot again unless every one of those rejections is withdrawn, or Slop Cash clears it. To use another card, choose Replace card instead.`
          : `Your open pull requests on projects that ask for a card will be asked for one again, with a new 24 hours. Removing a card after a maintainer rejects your pull request, and before the charge, stops you using cards with Slopbot until that rejection is withdrawn or Slop Cash clears it.`}
      </p>
    </ConfirmDialog>
  );
}

function Listed({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="font-medium">{title}</h3>
      <ul>{children}</ul>
    </div>
  );
}

function Card({ runtime, githubId, saved, onChanged }: { runtime: PageRuntime; githubId: string; saved: SavedCardView; onChanged: () => void }) {
  const { busy, error, act } = useAction(runtime, "The refund was not recorded. Try again.");
  const due = saved.notices[0];
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-56">{cardWords(saved.card)}</p>
        {saved.card?.state === "active" ? (
          <div className="flex flex-wrap gap-2">
            {due === undefined ? null : (
              <Button asChild variant="outline" size="sm">
                <a href={`/slopbot/card/${due.repository}/${String(due.pullNumber)}`}>Replace card</a>
              </Button>
            )}
            <RemoveCard runtime={runtime} githubId={githubId} notices={saved.notices.length} onRemoved={onChanged} />
          </div>
        ) : null}
      </div>
      <p className="text-muted-foreground">{cardTerms.billing}</p>
      {saved.notices.length > 0 ? (
        <Listed title="To be charged">
          {saved.notices.map((notice) => (
            <ListItem key={`${notice.repository}#${String(notice.pullNumber)}`} title={<PullLink repository={notice.repository} number={notice.pullNumber} />} detail={notice.chargesAfter === null ? "Slopbot is still checking who closed it" : `After ${utc(notice.chargesAfter)}, unless the maintainer waives it`} />
          ))}
        </Listed>
      ) : null}
      {saved.charges.length > 0 ? (
        <Listed title="Past charges">
          {saved.charges.map((charge) => (
            <ListItem key={`${charge.repository ?? ""}#${String(charge.pullNumber)}`} title={<PullLink repository={charge.repository} number={charge.pullNumber} />} detail={`${chargeWords[charge.state]}, ${utc(charge.chargedAt)}`} trailing={dollars(charge.amountMinor)} />
          ))}
        </Listed>
      ) : null}
      {refundWords[saved.refund] ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-56">{refundWords[saved.refund]}</p>
          {saved.refund === "available" ? (
            <Button variant="outline" size="sm" loading={busy} onClick={() => act(askForRefund(githubId), onChanged)}>
              Get a refund
            </Button>
          ) : null}
        </div>
      ) : null}
      {error ? <Alert variant="destructive">{error}</Alert> : null}
    </div>
  );
}

export function SavedCard({ runtime, githubId, section }: { runtime: PageRuntime; githubId: string; section: (children: ReactNode) => ReactNode }) {
  const key = savedCardKey(githubId);
  const read = usePrivateOnce(runtime, key, () => loadSavedCard(githubId));
  const again = () => retryOnce(runtime, key);
  if (read.status === "running" || (read.status === "done" && !read.value.on)) return null;
  if (read.status === "failed") {
    return section(
      <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={again}>Retry</Button>}>
        {read.message}
      </Alert>,
    );
  }
  return read.value.on ? section(<Card runtime={runtime} githubId={githubId} saved={read.value} onChanged={again} />) : null;
}
