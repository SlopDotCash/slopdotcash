// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants } from "@repo/ui";
import { REPORT_DEPOSIT_USD_TEXT } from "../../../projections/reportDeposit.ts";
import type { TermsPage } from "./terms.ts";

export const secureYourRepo: TermsPage = {
  title: "Private security reporting for your repo",
  stamp: "Updated 3 December 2026.",
  status: (
    <>
      <p>
        <strong>
          List your open-source repo on Slop Cash and get a private inbox for
          security reports, with the noise filtered out before it reaches you.
          Free.
        </strong>
      </p>
      <p className="mt-3">
        <a className={buttonVariants({ variant: "primary" })} href="/projects/new">
          List your repo
        </a>
      </p>
    </>
  ),
  body: (
    <>
      <h2>The problem</h2>
      <p>
        Maintainers are getting more vulnerability reports than ever, and many
        are written by AI tools and never checked by the person sending them.
        Each one still takes a maintainer's time to read, reproduce and answer.
      </p>

      <h2>What you get</h2>
      <ul>
        <li>
          <strong>Reports stay private.</strong> Researchers report through
          Slop, never in a public issue or pull request. A report you accept
          can be sent to GitHub as a private security advisory on your repo.
        </li>
        <li>
          <strong>A deposit on every report.</strong> The reporter puts down
          about {REPORT_DEPOSIT_USD_TEXT} US dollars before the report is
          screened. They get it back unless the report is closed as spam, a
          duplicate or out of scope. You can turn this off.
        </li>
        <li>
          <strong>Proof required.</strong> A report must come with steps you
          can run. Theory, scanner output and AI output the reporter cannot
          reproduce or explain do not qualify, and that rule is published on
          your project's security page before anyone reports.
        </li>
        <li>
          <strong>Routine reports handled for you.</strong> Exact duplicates,
          reports that match your published "does not qualify" list, and
          reports with no proof are closed with a plain reason or sent back to
          the reporter. A close is made only when two separate checks agree,
          never when a loss of funds looks possible, and the reporter can
          appeal it once, to you.
        </li>
        <li>
          <strong>You decide the rest.</strong> Everything else reaches your
          inbox on slop.cash, already screened and ranked, with a weekly
          reminder if reports are waiting.
        </li>
        <li>
          <strong>Free pull request review too.</strong> Slopbot reviews new
          pull requests on your repo at no cost.
        </li>
      </ul>

      <h2>What it costs</h2>
      <p>
        Listing, private reporting, screening and Slopbot review are free. If
        you choose to offer a reward for critical findings, you set the amount,
        and Slop keeps 25% of any reward paid. A reward is optional. Programs
        that pay a monthly fee keep the whole reward for the researcher. Ask us
        at <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
      </p>

      <h2>How to set it up</h2>
      <ol>
        <li>
          List your repo at <a href="/projects/new">slop.cash/projects/new</a>.
          Sign in with GitHub.
        </li>
        <li>
          Install Slopbot when the setup asks. Choose "Only select
          repositories" and pick this repo. Slopbot gets no access to your
          other repositories.
        </li>
        <li>
          Your project is checked automatically, then it goes live with its own
          security page.
        </li>
      </ol>

      <h2>Questions</h2>
      <p>
        Email <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> · <a href="/how-it-works">How it works</a> ·{" "}
      <a href="/projects/new">List your repo</a> ·{" "}
      <a href="/security">Reporting a vulnerability?</a>
    </>
  ),
};
