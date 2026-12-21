// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { buttonVariants, CommandBlock, ExternalLink } from "@repo/ui";
import type { TermsPage } from "./terms.ts";

const copyLabels = { ready: "Copy", copied: "Copied", failed: "Select text" } as const;

export const learn: TermsPage = {
  title: "Learn to code on real projects",
  stamp: "Updated 21 December 2026.",
  status: (
    <>
      <p>
        <strong>
          Make your first open-source contribution with an AI coding agent. The
          agent writes the code, you read it, and a real maintainer reviews it.
        </strong>
      </p>
      <p className="mt-3 mb-2">Paste this into your coding agent:</p>
      <CommandBlock layout="inline" command="Read https://slop.cash/SKILL.md and follow it. I want to make my first contribution." label="First contribution prompt" copyLabel="Copy first contribution prompt" copyLabels={copyLabels} restAfter={1600} />
      <p className="mt-3 text-sm">
        On your phone? Open slop.cash/learn on your computer. The agent has to
        run there.
      </p>
    </>
  ),
  body: (
    <>
      <h2>Three steps</h2>
      <ol>
        <li>
          <strong>Get set up.</strong> You need a free{" "}
          <ExternalLink href="https://github.com/signup">GitHub account</ExternalLink>{" "}
          and a coding agent on your computer, such as{" "}
          <ExternalLink href="https://code.claude.com/">Claude Code</ExternalLink>,{" "}
          <ExternalLink href="https://chatgpt.com/codex">Codex</ExternalLink> or{" "}
          <ExternalLink href="https://cursor.com/">Cursor</ExternalLink>. If a
          tool is missing, ask your agent to help you install it.
        </li>
        <li>
          <strong>Paste the prompt and pick a project.</strong> The agent reads
          the project's rules, finds something to work on and prepares a pull
          request, which is a proposed change to the project's code.
        </li>
        <li>
          <strong>Read it before you send it.</strong> Ask your agent to explain
          every line you do not understand. A maintainer then accepts it, asks
          for changes or closes it. Their comments are the lesson.
        </li>
      </ol>

      <h2>Good places to start</h2>
      <ul>
        <li>
          <a href="/projects/fly-ai">fly.ai</a>: a computer model of a fruit
          fly's whole brain, with a desktop pet.
        </li>
        <li>
          <a href="/projects/gocode">gocode</a>: an AI coding agent written in
          the Go language.
        </li>
        <li>
          <a href="/projects/inscrib3-wallet">Inscrib3 Wallet</a>: a wallet that
          runs in your browser.
        </li>
        <li>
          <a href="/projects/thenetwork">The Network</a>: helps people meet
          through their AI agents.
        </li>
      </ul>
      <p>
        Or <a href="/#projects">see every project</a>.
      </p>

      <h2>Can the work be paid?</h2>
      <p>
        Some projects fund a monthly pool. It is split among the people whose
        work the maintainers merged that month, less a 2% fee. Work that is not
        merged gets nothing, and many projects have no pool, so treat a first
        contribution as practice. A few projects ask for a small refundable fee
        when you open a pull request; the project's page says so.
      </p>
      <p>
        <a className={buttonVariants({ variant: "primary" })} href="/login">
          Sign in with GitHub
        </a>
      </p>
      <p>Signing in is free. It lets you add a payout wallet and follow your awards.</p>

      <h2>Lessons from real fixes</h2>
      <p>Each one is a short post about a change that was merged on a Slop Cash project.</p>
      <ul>
        <li>
          <ExternalLink href="https://t.me/SlopCashWanted/11">Silent failure</ExternalLink>: when an app says "Done" and it was not.
        </li>
        <li>
          <ExternalLink href="https://t.me/SlopCashWanted/20">Cron job</ExternalLink>: a schedule set for 30 February.
        </li>
        <li>
          <ExternalLink href="https://t.me/SlopCashWanted/48">Caching</ExternalLink>: how saving data for later can lose it.
        </li>
        <li>
          <ExternalLink href="https://t.me/SlopCashWanted/37">Input validation</ExternalLink>: a robot told to take minus three steps.
        </li>
        <li>
          <ExternalLink href="https://t.me/SlopCashWanted/19">Environment variable</ExternalLink>: a blank setting that turned into zero.
        </li>
        <li>
          <ExternalLink href="https://t.me/SlopCashWanted/13">Off-by-one error</ExternalLink>: why you test a limit at its exact edge.
        </li>
        <li>
          <ExternalLink href="https://t.me/SlopCashWanted/9">Merge conflict</ExternalLink>: two changes to the same file.
        </li>
      </ul>
      <p>
        New lessons, quizzes and bug puzzles go up in our free{" "}
        <ExternalLink href="https://t.me/SlopCashWanted">Telegram channel</ExternalLink>. Stuck? Ask in the comments there.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> · <a href="/how-it-works">How it works</a> ·{" "}
      <a href="mailto:hello@slop.cash">hello@slop.cash</a>
    </>
  ),
};
