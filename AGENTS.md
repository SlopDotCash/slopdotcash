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

Operator decisions of December 2026 replace older text, open issues and
branches that say otherwise. Do not undo them, and read the owning
specification before changing the behaviour:

- Every accepted merge gets its standard Points as it lands. The queue that
  sized every merge has ended; only merges of 300 changed lines or more are
  sized, from 1 January 2027 by what they landed
  (`spec/points/scoringPolicy.md`, `spec/slopbot/landedDaily.md`).
- Contribution data comes from a server outside this repository, which
  publishes without a release. `daily-collection.yml` stays disabled
  (`spec/operations/dailyCollection.md`).
- Admission scans look only for malware, and every finished scan stops, waits
  for the operator or passes (`spec/security/admission.md`).
- Slopbot works on public repositories with no Slop project: cards, deposits,
  project shares and private reports (`spec/slopbot/cardGate.md`,
  `spec/cards/index.md`, `spec/security/privateReports.md`). Payouts to
  projects only record, and the fixed 5.00 fee is off, until the operator
  switches each on.
- Slopbot asks Surplus GPT-6.1 Sol first and Orbio stays off
  (`spec/slopbot/review.md`).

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

## Working on a task

- Open with the user's goal and the smallest change that meets it, and go on
  without waiting. If the evidence rules the change out, show it and stop.
- Proceed on reversible work. Give your real judgment; "no" is an answer.
- Notes a person left on a prototype in Studio are in `prototype/.notes.json`:
  apply each to the prototype and the spec, then remove it.

## Hard rules

- Never weaken, delete or rename a rule (`always`, `step`, `sometimes`,
  `leadsTo`, `law`) or a test just to make a check pass. When the user's
  request contradicts a rule, change the rule's prose and its Quint together
  and tell the user which rule changed and why.
- Logic belongs in the spec as a `pure def`. Hand-write `src/` only for what
  touches the outside world (VibeLang `.vibe` for effects, React `.tsx` for
  what a person sees) or what Quint cannot express.
- Run `pnpm accept` only when the user asks.
- Never edit `gen/`, `.spec-cache/`, `.studio/` or `spec/lock.json`, and add no
  Markdown documents: put what you learn in the spec, a test or an existing
  document.
- Fix the root cause, not the symptom.

Comments, effect hooks, timers, secrets, test citations and libraries outside
the stack are checked by the lint and `pnpm check`; under Claude Code and
Factory Droid a hook also guards what the tools own, new Markdown, deleted
tests and recorded traces, unless the clone ran
`vibestack worktrees hook uninstall`. Their messages say what to do.

## Pull request spec alignment

- Every pull request must align with its owning specification under `spec/`
  ([spec/index.md](spec/index.md) and its linked domain specs). Any behavioral
  change must match or update the owning spec stories, rules, prose and Quint
  model together, and cite the owning spec heading(s) in the pull request and
  its tests.
- Pure domain logic belongs in `spec/` as `pure def`. Hand-written `src/` is
  limited to effects (`.vibe`), UI (`.tsx`), and proved `//@` helpers that
  Quint cannot express.
- Pull requests must never hand-edit tool-owned files (`gen/`, `.spec-cache/`,
  `.studio/`, `spec/lock.json`, `lemmascript.json`), weaken, delete or rename
  formal rules (`always`, `step`, `sometimes`, `leadsTo`, `law`) or tests, or
  add stray Markdown documents outside `spec/`, `docs/`, `skills/` or
  `prototype/`.
- Every pull request must pass `pnpm cli pr-gate` (no uncited tests,
  generated-only tests, dangling citations, drivers importing `gen/` at
  runtime, or unformalized stories/rules). Pull requests that contradict the
  owning spec or violate these rules are out of scope.

## The stack

The default scaffold uses Node 26 and pnpm, the spec and the code `gen/`
derives from it, VibeLang on Effect 4 for effects, React with Vite for the
interface, Tailwind CSS v4 on the project's design tokens, Alchemy v2 on
Cloudflare (Workers, Static Assets, Pages, D1, R2, Queues, Containers, and
SQLite Durable Objects), and Vitest. The lint refuses other state and UI
libraries, Jest, Mocha, AVA and `node:test`. `pnpm exec vibestack doctor`
detects other package managers, task runners, deploy tools, and older Tailwind
or Alchemy, and fails on them unless a `typescript` or `specs-only` project
brings its own.

An owner that declares a different language or runtime in an optional
`vibestack.json` (absent in this repository, which uses the default root
configuration) uses that target's toolchain. TypeScript owners use the generated Effect
adapter or plain store. Rust owners use Cargo, single-pass strict Clippy (with
`cargo fmt --check`), and nextest or Cargo tests. Python owners use uv,
Pyright (`basedpyright`/`ty`/`mypy`), Ruff lint/format, and pytest. Solidity
uses Foundry. Solana uses Codama and checks IDL parity. Native shells use
Capacitor, Tauri, or UniFFI (Swift/Kotlin). The same spec defines the machine
and rules for each target. See [SPEC.md](SPEC.md#one-spec-tree) for
configuration and the reference projects under
[vibestack/examples/](vibestack/README.md#repository).

## Writing code

- Reuse and extend what exists before adding. One path: no flags or
  settings for a change. Compact.
- No comments but spec citations and tool directives.
- No effect hooks, timers or `console`: shared state lives in the spec-backed
  Machine. An `eslint-disable` names its rules and says why after `--`, never
  for `code/*`, `barrel/*`, `machine/*`, `vibestack/*` or `no-console`.
- When `vibestack/version` reports that the project is behind on a Vibestack
  minor or point release, run `pnpm exec vibestack upgrade` before continuing.

## Tests

- A test walks a story through the real shell and cites it by heading:
  `// spec/index.md, "Story: Check out"`. Extend the journey that cites a
  story before adding a test.
- Run real services; fake only one that costs money or cannot be reset
  locally, once, at its network boundary. Never mock your own code or compare
  pictures.

## TypeScript best practices

Parse external data into a named type at the boundary and trust it inside;
the compiler and the type-checked lint carry the rest.

## Definition of done

- Open every Slop pull request against `develop`, the default
  branch. Follow the [pull request requirements](CONTRIBUTING.md#pull-requests).
- Verify that the proposed merge fully implements and integrates the top-level
  stories and models in [spec/index.md](spec/index.md) and its linked specs.
  Every change follows its owning stories, rules and models exactly. Cite them
  and verify the affected behavior through the real application entry points.
- Show before-and-after results for every code change using the same scenario
  on the base and proposed revisions. For UI changes, attach before-and-after
  screenshots of the affected flow and include its required browser evidence.
- Run `pnpm verify --continue` for every pull request. Record the results for
  the proposed revision, including Quint, Dafny, Bombadil and all other
  required checks and tests. Merge only when 100% of required checks pass and
  the change satisfies the [Vibestack requirements](SPEC.md) and
  [TypeScript conventions](#typescript-best-practices).
- Remove dead and duplicate code, unnecessary files and temporary artifacts
  from the change. Review the diff against [Writing code](#writing-code).
- `pnpm check`, `pnpm lint`, and `pnpm analyze` are green, and your summary
  names every rule you changed or removed. If you changed `vibestack/`,
  `pnpm selftest` passes, with a case for each new kind of mistake it catches.

## Where the rest is

Skills load when their work comes up: `prove` for a `proof` stage `✗`,
`remote` for `[remote]` lines and boxes, `alchemy` for deploying, `worktrees`
for parallel work, and [`benchmark-checklist`](.agents/skills/benchmark-checklist/SKILL.md)
before measuring performance. The commands and Studio are in vibestack's
[README.md](vibestack/README.md#commands); the tools, tests and CI in
[CONTRIBUTING.md](CONTRIBUTING.md). Polyglot projects can configure Studio's `dev`, `build`, and `check` commands
in an optional `vibestack.json` under `studio`.
`vibestack device --capacitor|--tauri|--uniffi` runs device tooling locally
([README.md, Commands](vibestack/README.md#commands)).
