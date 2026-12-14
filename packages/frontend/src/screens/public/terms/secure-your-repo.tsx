// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants, Input } from "@repo/ui";
import { REPORT_DEPOSIT_USD_TEXT } from "../../../projections/reportDeposit.ts";
import type { TermsPage } from "./terms.ts";

function RepoBox() {
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const repo = new FormData(event.currentTarget).get("repo");
        if (typeof repo === "string" && repo.trim() !== "") window.location.assign(`/projects/new?repo=${encodeURIComponent(repo.trim())}`);
      }}
    >
      <label className="min-w-0 flex-1 basis-64 text-sm font-medium">
        Your GitHub repo
        <Input className="mt-1" type="text" name="repo" placeholder="owner/repository or GitHub link" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={300} required />
      </label>
      <button className={buttonVariants({ variant: "primary" })} type="submit">
        List your repo
      </button>
    </form>
  );
}

export const secureYourRepo: TermsPage = {
  title: "Private security reporting for your repo",
  stamp: "Updated 13 December 2026.",
  status: (
    <>
      <p>
        <strong>
          A private inbox for security reports on your open-source repo. Every
          report needs proof you can run, and the noise is closed before it
          reaches you. Free.
        </strong>
      </p>
      <RepoBox />
      <p className="mt-2 text-sm">Takes about two minutes. Sign in with GitHub on the next page.</p>
      <p className="mt-2 text-sm">
        More than 300 private reports have come in through Slop Cash. See a live example:{" "}
        <a href="/projects/slopdotcash/security">Slop's own security program</a>.
      </p>
    </>
  ),
  body: (
    <>
      <h2>Why not a public issue?</h2>
      <p>
        A public issue shows attackers the bug before it is fixed, and AI tools
        now send maintainers reports nobody checked. Slop keeps reports private
        and filters them first.
      </p>

      <h2>What you get</h2>
      <ul>
        <li>
          <strong>Private reports.</strong> One you accept can go to GitHub as
          a private security advisory on your repo.
        </li>
        <li>
          <strong>Proof required.</strong> Theory and scanner output do not
          qualify.
        </li>
        <li>
          <strong>A refundable deposit.</strong> The reporter puts down about{" "}
          {REPORT_DEPOSIT_USD_TEXT} US dollars, kept only if the report is spam,
          a duplicate or out of scope. You can turn it off.
        </li>
        <li>
          <strong>Noise closed for you.</strong> Duplicates and reports with no
          proof are closed with a reason; you decide the rest.
        </li>
        <li>
          <strong>Free pull request review.</strong> Slopbot reviews new pull
          requests on your repo.
        </li>
      </ul>

      <h2>What it costs</h2>
      <p>
        Nothing. If you choose to offer a reward for critical findings, you set
        it and Slop keeps 25% of any reward paid.
      </p>

      <p>
        <a className={buttonVariants({ variant: "primary" })} href="/projects/new">
          List your repo
        </a>
      </p>

      <p>
        Questions? Email <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> · <a href="/how-it-works">How it works</a> ·{" "}
      <a href="/security">Reporting a vulnerability?</a>
    </>
  ),
};
