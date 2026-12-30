// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants } from "@repo/ui";
import { depositTerms } from "../../cards/deposits.ts";
import { cardTerms, maintainerTerms } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const { amount, help, noticeDays, page, payer } = cardTerms;
const { monthlyCap, percent } = maintainerTerms;

function AddSlopbot() {
  return (
    <a className={buttonVariants({ variant: "primary" })} href="/slopbot/setup">
      Add Slopbot to your repo
    </a>
  );
}

export const slopbot = (deposits: boolean): TermsPage => ({
  title: "Turn your pull requests into money",
  stamp: "Slopbot for GitHub",
  status: (
    <>
      <p className="text-base">
        <strong>
          Contributors pay you when you reject their work. Anyone new puts{" "}
          {amount} behind their pull request. Merge it and it costs them nothing. Reject it and they pay the {amount}, and your
          project gets {percent}% after card fees.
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
          <strong>Someone new opens a pull request.</strong>{" "}
          {deposits ? (
            <>
              Slopbot gives them a choice: save a card or pay a refundable{" "}
              {depositTerms.price} deposit in USDC or USDG.
            </>
          ) : (
            <>Slopbot asks them to save a card.</>
          )}
        </li>
        <li>
          <strong>{deposits ? "Neither" : "No card"} in 24 hours?</strong>{" "}
          Slopbot closes it.{" "}
          {deposits ? "Doing either later reopens it." : "Saving a card later reopens it."}
        </li>
        <li>
          <strong>{deposits ? "Card saved or deposit paid?" : "Card saved?"}</strong>{" "}
          Slopbot adds an AI review, and you review as usual.
        </li>
        <li>
          <strong>You decide.</strong> Merge it and they pay nothing. Reject it
          and they pay {amount} after {noticeDays} days&apos; notice.
          {deposits
            ? ` A deposit comes back if you merge, and is kept ${String(depositTerms.noticeDays)} days after the notice if you reject.`
            : null}
        </li>
      </ol>

      <h2>How you get paid</h2>
      <ul>
        <li>
          <strong>Your project gets {percent}% of the {amount}</strong>, after card
          fees, up to {`$${monthlyCap / 100}`} a month from cards.
          {deposits ? ` Stablecoin deposits pay ${depositTerms.projectPart} each, with a limit of their own.` : null}
        </li>
        <li>
          <strong>Your repo qualifies</strong> if it is at least 6 months old and
          has merged work from 3 outside people. A newer repo can still use
          Slopbot for free.
        </li>
        <li>
          <strong>Turn it on at setup.</strong> It counts for pull requests
          Slopbot asks about after that.
        </li>
      </ul>
      <p>
        The <a href={maintainerTerms.page}>maintainer terms</a> cover the limits,
        the wait and when payouts start.
      </p>

      <h2>Set it up</h2>
      <ol>
        <li>Install Slopbot on GitHub.</li>
        <li>Pick your repo.</li>
        <li>Turn it on, and turn on your share. Only new pull requests are asked.</li>
      </ol>

      <h2>Two more things you can switch on</h2>
      <ul>
        <li>
          <strong>Private security reports.</strong> Free, on the same setup
          page. <a href="/secure-your-repo">How it works</a>.
        </li>
        <li>
          <strong>Money for the work you want.</strong> Fund a monthly pool, a
          prize or security rewards, and your project shows up in front of
          contributors. <a href="/projects/new">List your repo</a>.
        </li>
      </ul>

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
        {deposits ? (
          <li>
            <strong>Cards only, if you prefer.</strong> You can turn the stablecoin
            deposit off when you set it up, or later.
          </li>
        ) : null}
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
          it&apos;s merged. If it&apos;s rejected, you pay {amount}. The project
          gets part of that.
        </p>
      </div>
      <p>
        They save the card on Stripe&apos;s page, and one card works on every
        repo that uses Slopbot. Closing their own pull request costs nothing.
      </p>
      {deposits ? (
        <p>
          Someone who picks the deposit pays it from their own wallet, in USDC
          on Base or USDG on Robinhood Chain. It covers that one pull request.
        </p>
      ) : null}

      <h2>Who provides it</h2>
      <p>
        {payer} provides the card service under license from Slop Cash, and makes
        the charge. Read the <a href={page}>card terms</a>.
      </p>
      {deposits ? (
        <p>
          Slop Cash alone provides the deposit. Read the{" "}
          <a href={depositTerms.page}>deposit terms</a>.
        </p>
      ) : null}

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
      {deposits ? (
        <>
          <a href={depositTerms.page}>Deposit terms</a> ·{" "}
        </>
      ) : null}
      <a href="/privacy">Privacy policy</a>
    </>
  ),
});
