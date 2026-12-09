# Operating procedure for agents

## Slop specification migration

Start with `spec/index.md` and `docs/migration.md`. The branch is in the
implementation phase: the owner issued the implementation task on
15 November 2026. Product code is written against the spec tree, and the
specification rules below still bind every change. Run `pnpm accept` only at
the owner's request. Keep every approved requirement, source mapping and
historical exception visible. The pinned PRD and Slop policies under `docs/`
are migration sources. Their legacy Bun commands do not replace the Vibestack
toolchain below.

The user's 13 November 2026 decision requires new project automatic-closure
consent to start unchecked. Missing saved consent remains false. This overrides
the selected-by-default sentence in the preserved PRD snapshot.

Owner decision, 30 November 2026: paid trace licensing has ended and no trace
was ever sold. Existing licences and settings are withdrawn with an
append-only `program_retired` record, and nothing grants a licence again. The
account offer is "Collect traces" under private trace contract version 4: a
qualifying uploaded trace doubles its author's own accepted-work Points for
that work unit, once, from reward month 2026-12. This changes monthly shares;
2026-11 and frozen months stay unchanged. PRD sections 4, 7, 8 and 11 hold the
qualification rules.

The original models under `reference/` are immutable evidence. Only `spec/`
defines the new generated product core. Preserve private-data and signer
boundaries, current authority, exact financial states, immutable history and
external evidence requirements throughout the migration. Do not infer product
completion from passing model checks or the template greeting example.

`lucide-react` is the single icon library, as on `development`. "No code
comments" below also covers narratives: an explanation a reviewer needs goes in
the pull request, which describes its own diff and evidence. Never copy a
narrative from another change or leave one that the diff does not match.

Each application starts at `spec/index.md`: its stories, the rules each story
needs, and their Quint model. `gen/` is derived from it. `pnpm check` detects;
you translate: story → rule, rule → Quint, changed Quint → prose,
counterexample → rule. After any change to `spec/` or `src/`, run `pnpm check`
and fix the first `✗` it names until it says `next: all green`, or until all
that is left is the user's: review items to sign off and obligations to accept
unproved. A message that
cites a section of [SPEC.md](SPEC.md) or of this file is telling you to read
that section.

## Agentic Hackathon Overview

Colosseum × slop.cash introduces the world's first Agentic Hackathon on Solana:

1. **Anyone with a breakthrough Solana product idea ("Captains") submits a spec & public GitHub repo**—no massive founding team required.
2. **A global swarm of 777+ verified builders and their AI coding agents** (Claude Code, Codex, Hermes, OpenClaw, elizaOS) permissionlessly install the repo's verified `slop.cash` skill and co-build the product via real, tested Pull Requests.
3. **`Slopbot` + Solana USDC refundable spam deposits eliminate broken AI slop** before a Captain or Colosseum judge ever sees a submission.
4. **Immutable, maintainer-accepted `Slop Points` track every contributor's exact impact.** When a project wins a Colosseum Hackathon or Eternal prize, **Solana USDC winnings automatically split on-chain** between the Captain and every winning agent contributor—with public `/receipts`.
5. **Winning projects don't die after Demo Day:** Top winners seamlessly enter the **$250,000 Colosseum Accelerator** (or launch permissionlessly on **MetaDAO / Backable** on Solana), carrying an already-active contributor swarm, verified git history, and a clean contributor token/rev-share ledger.

## Working on a task

- Open with the user's goal and the smallest change that meets it, and go on
  without waiting. If the evidence rules the change out, show it and stop.
- Proceed on reversible work. Give your real judgment; "no" is an answer.
- Notes a person left on a prototype in Studio are in `prototype/.notes.json`:
  apply each to the prototype and the spec,