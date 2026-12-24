// spec/backend/slopbotEarlyAccess.md, "Story: Ask for Slopbot early access"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import type { TermsPage } from "./terms.ts";

export const slopbot: TermsPage = {
  title: "Keep junk pull requests out of your repo",
  stamp: "Slopbot early access",
  status: (
    <p className="text-base">
      <strong>
        Slopbot asks strangers to save a card before you spend time on their
        pull request. If you merge it, they pay nothing. If you reject it, they
        pay $2.
      </strong>
    </p>
  ),
  body: (
    <>
      <h2>How it will work</h2>
      <ol>
        <li>
          <strong>Someone new opens a pull request.</strong> Slopbot asks them
          to save a card.
        </li>
        <li>
          <strong>No card, no review.</strong> The pull request is labeled, then
          closed after 24 hours. They can come back later.
        </li>
        <li>
          <strong>Card saved? You review as usual.</strong> Slopbot adds its own
          AI review to help.
        </li>
        <li>
          <strong>You decide.</strong> Merge it and they pay nothing. Reject it
          and they pay $2 after 3 days&apos; notice. Rowoon Inc. provides the card service under license from Slop Cash, and makes the charge.
        </li>
      </ol>

      <h2>What a new contributor will see</h2>
      <div className="rounded-lg border border-border bg-card p-4">
        <p className="mb-3">
          <strong>Slopbot</strong> · example comment
        </p>
        <p className="mb-3">
          Thanks for the pull request. This project asks new contributors to
          save a card before a maintainer reviews their work.
        </p>
        <p>
          <strong>You pay nothing if it is merged.</strong> If it is rejected,
          you pay $2.
        </p>
      </div>

      <h2>You stay in control</h2>
      <ul>
        <li>
          <strong>Your team never pays.</strong> Neither does anyone on your
          trusted list.
        </li>
        <li>
          <strong>You can waive it</strong> on any pull request.
        </li>
        <li>
          <strong>
            Contributors who close their own pull request pay nothing.
          </strong>
        </li>
        <li>
          <strong>You make every merge decision.</strong>
        </li>
        <li>
          <strong>Turn it off whenever you like.</strong>
        </li>
      </ul>

      <h2>We use Slopbot ourselves</h2>
      <p>
        This December, Slopbot asked for a refundable deposit on more than
        10,000 pull requests to our own repo. Fewer than 1 in 100 paid.
      </p>

      <p>
        Questions? Email <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> · <a href="/how-it-works">How it works</a>
    </>
  ),
};
