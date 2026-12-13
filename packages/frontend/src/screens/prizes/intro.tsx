// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"
import { buttonVariants } from "@repo/ui";
import { prizesOpen, solanaPrizesOpen } from "./gate.ts";

export const prizesContact = "mailto:hello@slop.cash?subject=Prize";

export const prizesStamp = "Updated 13 December 2026.";

export function PrizesLead() {
  const open = prizesOpen();
  return (
    <>
      <p>
        <strong>
          Put up a prize for work on the open-source repos you care about. Pick
          the repos and the dates. Slop splits the prize by the work maintainers
          merged, or pays the winners you name.
        </strong>
      </p>
      <p className="mt-3">
        {open ? "Pick your repos and dates, then fund the prize from your wallet." : "Prizes are opening to their first sponsors. Write to us to set one up."}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-3">
        {open ? (
          <a className={buttonVariants({ variant: "primary" })} href="/prizes/new">Start a prize</a>
        ) : (
          <a className={buttonVariants({ variant: "primary" })} href={prizesContact}>Set up a prize</a>
        )}
        <a href="#open-prizes">See open prizes</a>
      </p>
    </>
  );
}

export function PrizesExplainer() {
  return (
    <>
      <h2>Why prizes run through Slop</h2>
      <p>
        Slop was built for monthly project pools: one project, an amount each
        month, split among the contributors whose work got merged. Hackathon
        tracks, research prizes and grant programs have a different shape: a
        fixed amount, a start and end date, often several repos, and sometimes
        winners picked by hand. They still belong on Slop, because the hard
        part is the same: paying for work that maintainers actually merged,
        not for submissions.
      </p>

      <h2>Who it is for</h2>
      <p>
        Hackathon organisers who want a track for work on existing repos,
        sponsors of research prizes, grant programs with a fixed budget, and
        teams that want outside review before a launch. If you are paying for
        open-source work over a fixed window, a prize fits.
      </p>

      <h2>How it works</h2>
      <ol>
        <li>
          You pick the repos, a start date and an end date. Each repo must be
          listed on Slop Cash, so its maintainers have agreed to take part.
        </li>
        <li>
          You fund the prize in {solanaPrizesOpen() ? "USDC on Base or Solana, or USDG on Robinhood Chain" : "USDC on Base or USDG on Robinhood Chain"}, or in a
          project token Slop has reviewed for that network, such as SLOP on
          Robinhood Chain. The
          prize is shown to contributors only once the full amount is in.
        </li>
        <li>
          Contributors work on the repos. Nobody claims a task, and nothing
          counts until a maintainer merges it.
        </li>
        <li>
          When the window closes, the prize is paid out by the rule you chose
          when you set it up.
        </li>
      </ol>

      <h2>Two ways to award it</h2>
      <ul>
        <li>
          <strong>Split by merged work.</strong> The prize is divided among the
          contributors whose work was merged on your repos during the window,
          with the same scoring Slop uses for project pools. The split is
          published for 72 hours before it can be paid, and you can object to
          it in that time.
        </li>
        <li>
          <strong>You pick the winners.</strong> You name the GitHub accounts,
          the amounts and a public reason for each award, for example "first
          working proof of lemma 4".
        </li>
      </ul>
      <p>
        Your own accounts and Slop's team accounts never receive an award.
      </p>

      <h2>The money is locked</h2>
      <p>
        Each prize sits in its own contract, or its own account on Solana, and
        that code cannot be upgraded. Once funded,
        the money stays in it until the awards are made or the payout deadline
        passes. For a split prize whose split has not been committed, leftover
        money stays locked until 90 days after the window ends, even if the
        payout deadline is sooner. You cannot take it back during the window,
        so contributors can see the prize is real before they start. Slop does
        not hold the money.
      </p>

      <h2>What it costs</h2>
      <p>
        Each event pays one flat fee, set by its total prize amount. The 2%
        the prize contract keeps from each award counts toward that fee. Your
        first event is free. Ask us for the fee at{" "}
        <a href="mailto:hello@slop.cash">hello@slop.cash</a>. Money
        left over goes back to you, less 2%, after the payout deadline, or 90
        days after the window ends for a split prize whose split has not been
        committed. An award a contributor never collects goes back to you, less
        2%, a year after it was made.
      </p>

      <h2>What Slop does not do</h2>
      <p>
        Slop does not judge ideas or pick winners for you. A prize pays for work
        that maintainers merged, or for the winners you choose in public.
      </p>

      <h2>Questions</h2>
      <p>
        Email <a href={prizesContact}>hello@slop.cash</a>.
      </p>
    </>
  );
}

export function PrizesLinks() {
  return (
    <>
      <a href="/">slop.cash</a> · <a href="/how-it-works">How it works</a> ·{" "}
      <a href="/sponsors">Fund a project</a> ·{" "}
      <a href="/projects/new">List your repo</a>
    </>
  );
}
