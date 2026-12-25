// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants } from "@repo/ui";
import { cardTerms } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const { amount, help, noticeDays, page, payer } = cardTerms;

function AddSlopbot() {
  return (
    <a className={buttonVariants({ variant: "primary" })} href="/slopbot/setup">
      Add Slopbot to your repo
    </a>
  );
}

export const slopbot: TermsPage = {
  title: "Keep junk pull requests out of your repo",
  stamp: "Slopbot for GitHub",
  status: (
    <>
      <p className="text-base">
        <strong>
          Slopbot asks new contributors to save a card before you review their
          pull request. Merge it and they pay nothing. Reject it and they pay{" "}
          {amount}.
        </strong>
      </p>
      <p className="mt-3">
        <AddSlopbot />
      </p>
      <p className="mt-2 text-sm">Free for you. For public repos not already listed on Slop Cash.</p>
    </>
  ),
  body: (
    <>
      <h2>How it works</h2>
      <ol>
        <li>
          <strong>Someone new opens a pull request.</strong> Slopbot asks them
          to save a card.
        </li>
        <li>
          <strong>No card in 24 hours?</strong> Slopbot closes it. Saving a card
          later reopens it.
        </li>
        <li>
          <strong>Card saved?</strong> Slopbot adds an AI review, and you review
          as usual.
        </li>
        <li>
          <strong>You decide.</strong> Merge it and they pay nothing. Reject it
          and they pay {amount} after {noticeDays} days&apos; notice.
        </li>
      </ol>

      <h2>Set it up</h2>
      <ol>
        <li>Install Slopbot on GitHub.</li>
        <li>Pick your repo.</li>
        <li>Turn it on. Only new pull requests are asked.</li>
      </ol>

      <h2>You stay in control</h2>
      <ul>
        <li>
          <strong>Your team is never asked.</strong> Neither is anyone you trust,
          or anyone whose work you have merged there before.
        </li>
        <li>
          <strong>Waive any charge.</strong> Comment{" "}
          <code>/slopbot waive</code> on the pull request.
        </li>
        <li>
          <strong>Every merge decision is yours.</strong>
        </li>
        <li>
          <strong>Turn it off at any time.</strong>
        </li>
      </ul>

      <h2>What contributors see</h2>
      <div className="rounded-lg border border-border bg-card p-4">
        <p className="mb-3">
          <strong>Slopbot</strong> · example comment
        </p>
        <p>
          Thanks for the pull request. This project asks new contributors to
          save a card before a maintainer reviews their work. You pay nothing if
          it&apos;s merged. If it&apos;s rejected, you pay {amount}.
        </p>
      </div>
      <p>
        They save the card on Stripe&apos;s page, and one card works on every
        repo that uses Slopbot. Closing their own pull request costs nothing.
      </p>

      <h2>Who provides it</h2>
      <p>
        {payer} provides the card service under license from Slop Cash, and makes
        the charge. Read the <a href={page}>card terms</a>.
      </p>

      <p>
        <AddSlopbot />
      </p>

      <p>
        Questions? Email <a href={`mailto:${help}`}>{help}</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> · <a href={page}>Card terms</a> ·{" "}
      <a href="/privacy">Privacy policy</a>
    </>
  ),
};
