// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants } from "@repo/ui";
import { depositTerms } from "../../cards/deposits.ts";
import { cardTerms, maintainerTerms } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const { amount, help, noticeDays, page, payer } = cardTerms;

function AddSlopbot() {
  return (
    <a className={buttonVariants({ variant: "primary" })} href="/slopbot/setup">
      Add Slopbot to your repo
    </a>
  );
}

export const slopbot = (deposits: boolean): TermsPage => ({
  title: "Keep junk pull requests out of your repo",
  stamp: "Slopbot for GitHub",
  status: (
    <>
      <p className="text-base">
        <strong>
          Slopbot asks new contributors to save a card
          {deposits ? ` or pay a refundable ${amount} deposit` : ""}{" "}
          before you review their pull request. Merge it and it costs them
          nothing. Reject it and it costs them {amount}.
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
          it&apos;s merged. If it&apos;s rejected, you pay {amount}.
        </p>
      </div>
      <p>
        They save the card on Stripe&apos;s page, and one card works on every
        repo that uses Slopbot. Closing their own pull request costs nothing.
      </p>
      {deposits ? (
        <>
          <p>
            Someone who picks the deposit pays it from their own wallet, in USDC
            on Base or USDG on Robinhood Chain. It covers that one pull request.
          </p>

          <h2>Your project can get part of it</h2>
          <p>
            If your repo qualifies, your project can get part of what a rejected
            contributor pays. Slop Cash keeps the deposit and plans to pay your
            project {depositTerms.projectPart} of it, each month, to the wallet
            you set.
            Payouts have not started yet, for cards or for deposits. Read the{" "}
            <a href={maintainerTerms.page}>maintainer terms</a>.
          </p>
        </>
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
