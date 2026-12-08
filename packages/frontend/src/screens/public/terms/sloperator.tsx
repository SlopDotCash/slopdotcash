// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants, ExternalLink } from "@repo/ui";
import type { TermsPage } from "./terms.ts";

const DOWNLOAD_URL = "https://github.com/SlopDotCash/sloperator/releases/latest/download/Sloperator.dmg";
const RELEASES_URL = "https://github.com/SlopDotCash/sloperator/releases";
const SOURCE_URL = "https://github.com/SlopDotCash/sloperator";

export const sloperator: TermsPage = {
  title: "Sloperator for macOS",
  stamp: "Updated 6 December 2026.",
  status: (
    <>
      <p>
        <strong>
          One Mac app that runs your coding agents across all your AI
          subscriptions, your repositories and funded slop.cash projects.
        </strong>
      </p>
      <p className="mt-3">
        <a className={buttonVariants({ variant: "primary" })} href={DOWNLOAD_URL}>
          Download for macOS
        </a>
      </p>
    </>
  ),
  body: (
    <>
      <h2>What it does</h2>
      <ul>
        <li>
          <strong>Accounts.</strong> Every AI subscription account in one
          place, with its usage and reset times. When one runs out, work moves
          to the next account by itself.
        </li>
        <li>
          <strong>GitHub accounts.</strong> Keep several signed in and choose
          which one Sloperator acts as, without changing your own{" "}
          <code>gh</code> setup.
        </li>
        <li>
          <strong>Containers.</strong> Builds, tests and other people's code
          run in boat.dev containers, off your Mac.
        </li>
        <li>
          <strong>Auto-maintainer.</strong> Reviews and fixes the pull requests
          on your repositories, and merges only what passes your rules.
        </li>
        <li>
          <strong>Auto-contributor.</strong> Finds funded slop.cash projects,
          picks work nobody else has in hand, and opens pull requests with
          proof.
        </li>
        <li>
          <strong>Traces.</strong> Every run's trace is kept on your Mac. With
          the option on, a contribution's trace is cleaned and stored on
          slop.cash. A qualifying trace doubles your Points for that pull
          request. Nothing is sold.
        </li>
      </ul>

      <h2>What you need</h2>
      <ul>
        <li>macOS 14 or later, on Apple silicon or Intel.</li>
        <li>
          The command-line tools for the AI providers you use, plus{" "}
          <code>git</code>. GitHub's <code>gh</code> and boat.dev's{" "}
          <code>boat</code> are optional.
        </li>
      </ul>

      <h2>Source</h2>
      <p>
        Sloperator is open source:{" "}
        <ExternalLink href={SOURCE_URL}>github.com/SlopDotCash/sloperator</ExternalLink>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> · <a href="/how-it-works">How it works</a> ·{" "}
      <ExternalLink href={RELEASES_URL}>Releases</ExternalLink> ·{" "}
      <ExternalLink href={SOURCE_URL}>GitHub</ExternalLink>
    </>
  ),
};
