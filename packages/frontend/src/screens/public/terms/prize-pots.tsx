// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants } from "@repo/ui";
import { prizesOpen } from "../../prizes/gate.ts";
import type { TermsPage } from "./terms.ts";

const contact = "mailto:hello@slop.cash?subject=Prize%20pot";

function StartPrizePot() {
  const open = prizesOpen();
  return (
    <>
      <p className="mt-3">
        {open ? "Pick your repos and dates, then fund the pot from your wallet." : "Prize pots are opening to their first sponsors. Write to us to set one up."}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-3">
        {open ? (
          <a className={buttonVariants({ variant: "primary" })} href="/prizes/new">Start a prize pot</a>
        ) : (
          <a className={buttonVariants({ variant: "primary" })} href={contact}>Set up a prize pot</a>
        )}
        <a href="/prizes">See open pots</a>
      </p>
    </>
  );
}

export const prizePots: TermsPage = {
  title: "Prize pots for open-source work",
  stamp: "Updated 7 December 2026.",
  status: (
    <>
      <p>
        <strong>
          Put up a prize for work on the open-source repos you care about. Pick
          the repos and the dates. Slop splits the pot by the work maintainers
          merged, or pays the winners you name.
        </strong>
      </p>
      <StartPrizePot />
    </>
  ),
  body: (
    <>
      <h2>Who it is for</h2>
      <p>
        Hackathon organisers who want a track for work on existing repos,
        sponsors of research prizes, grant programs with a fixed budget, and
        teams that want outside review before a launch. If you are paying for
        open-source work over a fixed window, a prize pot fits.
      </p>

      <h2>How it works</h2>
      <ol>
        <li>
          You pick the repos, a start date and an end date. Each repo must be
          listed on Slop Cash, so its maintainers have agreed to take part.
        </li>
        <li>
          You fund the pot in USDC on Base or USDG on Robinhood Chain. The pot
          is shown to contributors only once the full amount is in.
        </li>
        <li>
          Contributors work on the repos. Nobody claims a task, and nothing
          counts until a maintainer merges it.
        </li>
        <li>
          When the window closes, the pot is paid out by the rule you chose
          when you set it up.
        </li>
      </ol>

      <h2>Two ways to award it</h2>
      <ul>
        <li>
          <strong>Split by merged work.</strong> The pot is divided among the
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
        Each pot is its own contract, and it cannot be upgraded. Once funded,
        the money stays in it until the awards are made or the payout deadline
        passes. You cannot take it back during the window, so contributors can
        see the prize is real before they start. Slop does not hold the money.
      </p>

      <h2>What it costs</h2>
      <p>
        Setting up a pot is free. Slop keeps 2% of each award paid. Money left
        over after the payout deadline goes back to you, less 2%. An award a
        contributor never collects goes back to you, less 2%, a year after it
        was made.
      </p>

      <h2>What Slop does not do</h2>
      <p>
        Slop does not judge ideas or pick winners for you. A pot pays for work
        that maintainers merged, or for the winners you choose in public.
      </p>

      <h2>Questions</h2>
      <p>
        Email <a href={contact}>hello@slop.cash</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> · <a href="/how-it-works">How it works</a> ·{" "}
      <a href="/sponsors">Fund a project</a> ·{" "}
      <a href="/projects/new">List your repo</a>
    </>
  ),
};
