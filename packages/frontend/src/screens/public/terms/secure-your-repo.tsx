// spec/slopbot/cardPages.md, "Setup opens on what the maintainer came for, and ends with what they can fund"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants, Input } from "@repo/ui";
import { cardTerms } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const setup = "/slopbot/setup?for=reports";

function RepoBox() {
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const repo = new FormData(event.currentTarget).get("repo");
        if (typeof repo === "string" && repo.trim() !== "") window.location.assign(`${setup}&repo=${encodeURIComponent(repo.trim())}`);
      }}
    >
      <label className="min-w-0 flex-1 basis-64 text-sm font-medium">
        Your GitHub repo
        <Input className="mt-1" type="text" name="repo" placeholder="owner/repository or GitHub link" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={300} required />
      </label>
      <button className={buttonVariants({ variant: "primary" })} type="submit">
        Turn on private reports
      </button>
    </form>
  );
}

export const secureYourRepo: TermsPage = {
  title: "Private security reporting for your repo",
  stamp: "Updated 28 December 2026.",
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
      <p className="mt-2 text-sm">Takes about two minutes. You need admin access to the repo. Sign in with GitHub on the next page.</p>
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
          <strong>Your own report page.</strong> Link to it from your README or
          security policy. Only your repo&apos;s admins read what comes in.
        </li>
        <li>
          <strong>Proof required.</strong> Theory and scanner output do not
          qualify.
        </li>
        <li>
          <strong>Noise closed for you.</strong> Duplicates and reports with no
          proof are closed with a reason; you decide the rest.
        </li>
        <li>
          <strong>No flood.</strong> At most five new reports a day.
        </li>
      </ul>

      <h2>What it costs</h2>
      <p>
        Nothing, and you promise no reward. Turn it off at any time.
      </p>

      <h2>Want more?</h2>
      <ul>
        <li>
          <strong>Offer rewards.</strong>{" "}
          <a href="/projects/new">List your repo</a> on Slop Cash, free, and pay
          for serious findings. You set the reward, and Slop keeps 25% of any
          reward paid.
        </li>
        <li>
          <strong>Junk pull requests too?</strong> On the same setup page,{" "}
          <a href="/slopbot">Slopbot</a> can ask new contributors to put{" "}
          {cardTerms.amount} behind their work.
        </li>
      </ul>

      <p>
        <a className={buttonVariants({ variant: "primary" })} href={setup}>
          Turn on private reports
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
