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


Each application starts at `spec/index.md`: its stories, rules and Quint
model, with links to child specs wherever an area needs its own directory.
`gen/` is derived from it. Keep the spec true to what the user wants and
`pnpm check` green.

**Read this file in full before doing any work.**
The spec format, naming rules and everything the tools accept are in
[SPEC.md](SPEC.md); what a task needs beyond it is in
[Where the rest is](#where-the-rest-is).

## Working on a task

- **Your first message on a task** → tell the user, in your own words, their
  goal, the problem they are solving, and, if the task ships a change, the
  smallest change you expect to meet it. Don't wait for confirmation. If the
  evidence rules out the change the user asked for, show it and stop. Restate
  the user's goal in each subagent brief, and open each PR's `## Why` with it.
  Open each final report with it too, your final reply included, except after
  a fully specified one-line edit.
- **Any code** → name the data shape first, and choose its organizing
  structure per [**principle-model-the-domain**](.agents/skills/principle-model-the-domain/SKILL.md).
- **Code crossing a function boundary** → the
  [**architect** skill](.agents/skills/architect/SKILL.md), parallel design
  exploration before implementing.
- **Before building any feature** → run the
  [`make-it-secure` skill](.agents/skills/make-it-secure/SKILL.md) (Phase A)
  to model threats and abuse vectors before writing spec transitions or shell
  code.
- **Frontends and prototypes** → if the application has a frontend or terminal
  UI, follow the [`make-a-prototype` skill](.agents/skills/make-a-prototype/SKILL.md)
  to build and maintain an interactive HTML prototype in `prototype/` in sync
  with stories and specs, apply any feedback in `prototype/.notes.json` to both
  the prototype and specs (clearing addressed entries), and show it to the user
  in Vibestack Studio.
- **External services** → whenever a new external service is added, an
  integration changes, or an outbound API lacks an emulator, follow the
  [`external-service-testing` skill](.agents/skills/external-service-testing/SKILL.md)
  to audit outbound calls (`pnpm exec vibestack emulate audit --json`), build a
  stateful network-boundary emulator (`vibestack/emulate` or
  `vercel-labs/emulate`) registered in `emulators/manifest.json`, and verify it
  against the real API locally when credentials exist (explicitly reporting any
  `unverified` or `stale` emulators).
- **Story-driven QA** → whenever a feature or change is added, follow the
  [`qa-testing` skill](.agents/skills/qa-testing/SKILL.md) to run
  change-scoped cached QA over affected `spec/**/*.md` stories
  (`pnpm exec vibestack qa plan --changed --json` and
  `pnpm exec vibestack qa run --changed --json`), thoroughly test changed
  user-facing flows end-to-end for bugs, UX gaps, and inconsistencies,
  crystallize checks into deterministic tests, and stamp cached receipts.
- **Just do it.** Use any available MCP tool within its permissions. Reversible
  work and authorized external actions (team chat, ticket updates, kicking off
  evals) proceed without asking for confirmation.
- **Worktrees** → every worktree is listed in the git-ignored
  `.worktrees.json` at the main worktree's root, whoever makes it: the git
  hook `vibestack link` installs records each `git worktree add` with the
  agent that ran it, and `pnpm exec vibestack doctor` says if it is missing.
  Before parallel work run `pnpm exec vibestack worktrees` and reuse one that
  fits, or `pnpm exec vibestack worktrees add <name> --purpose "<what for>"`,
  or use your agent's own command; never `/tmp` or a scratch directory. In
  any worktree you did not make with `add`, record its purpose before
  anything else, with the command your agent's SessionStart hook prints or,
  where it prints none,
  `"$(git rev-parse --path-format=absolute --git-common-dir)/vibestack-hook" worktrees note . "<purpose>"`:
  neither needs an install there. After a
  merge and at the end of a session run `pnpm exec vibestack clean` and
  report what it can reclaim
  ([`worktrees` skill](.agents/skills/worktrees/SKILL.md)).
- **Vibestack Studio and review links** → during development in a project with a
  `spec/` tree, check `.studio/serving.json` (`curl -sf <url>`). At the start
  of a chat (skip for pure read-only questions or headless/remote environments
  without a browser) and after finishing a request, if Studio is not answering,
  start `pnpm dev` (or `pnpm studio` when no app dev script exists) as a
  background task—proceeding directly without asking—and include Studio's
  review link in chat (`<studioUrl>&view=prototypes` whenever prototypes exist
  or changed, plus the app's `Local: http://…` URL when running,
  http://localhost:5173 unless taken). For a phone, a scaffolded project's
  `pnpm cli device` prints the app's address and a QR code for the same
  Wi-Fi, runs `adb reverse` for each attached Android device, and regenerates
  `gen/` when a spec is saved (`--https` serves it from a self-signed
  certificate, for what a phone's browser allows only on a secure page, and
  is refused with `--ios` or `--android`; with no network it serves
  `127.0.0.1` alone). To see it on a device without a phone,
  `pnpm cli device --json --host 127.0.0.1 --ios` opens it in Safari in the
  iOS Simulator, on a server that answers this computer alone, and
  `--android` runs `adb reverse` and opens it in Chrome in an Android
  emulator. That was checked in a simulator and an emulator, never on a
  phone: there a saved `.tsx` edit or design token reaches the page as a hot
  update that keeps what was typed. A saved `.vibe` edit reaches it as a hot
  update that `src/main.tsx` takes without running again, so the page
  neither reloads nor loses what was typed or where focus was, in Safari in
  an iOS 18 Simulator, in Chrome in an API 35 emulator and in desktop
  Chromium; the machine's state is the new layer's, kept only as far as the
  layer stores it. Studio's App drawer shows the same: while the app answers
  on the network, its address, QR code, and the simulator and emulator
  commands that reuse that server; otherwise these `pnpm cli device`
  commands. `pnpm dev` keeps the app on `localhost`. With the app on
  `localhost`, the drawer's iOS command opened it in the Simulator on a
  server of its own; its Android command asked for `--target`, since several
  Android devices were attached, and opened it on the emulator once
  `--target` was given. The commands a running `pnpm cli device --port <n>`
  prints reused that server on both. The drawer itself was not clicked, and
  no phone has opened the app from its QR code.
- **Session overrides:** "Don't stop" / "going to bed" / "run until done" /
  "be fully autonomous" → keep going.
- **No is an acceptable answer.** Asked whether to do something, invited to add
  scope, or shown an approach, reply with your real judgment. Decline, push
  back, or say "this doesn't earn its place" when true. A recommendation is a
  judgment, not a validation. Agreement is not the default, candor over
  sycophancy.

## Remote boxes (cloud containers)

Heavy commands can run on a remote Linux box, a boat.dev sandbox per worktree or a
VM you reach over SSH, while agents, git and commits stay on this machine. Read the
[`remote` skill](.agents/skills/remote/SKILL.md) before setting up, configuring or
debugging one.

- **Setup** is the user's to run; propose it, since `add boat` opens a browser login.
  Once per machine: `pnpm exec vibestack remote setup` installs `vibestack-remote` and
  the `pnpm`, `npx`, `pnpx` and `vsr` shims in `~/.local/bin`, which must come first on
  PATH, writes a marked block into `~/.zshenv` and `~/.bash_profile` (or `~/.profile`)
  that keeps them ahead of nvm, and tells Claude Code, Codex and Gemini/Antigravity how
  to use the boxes in their global instructions (`~/.claude/CLAUDE.md`,
  `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md`); then `vibestack-remote add boat` or
  `vibestack-remote add ssh <host>`. Once per
  repository: `vibestack-remote enable` covers every worktree and branch of it;
  `vibestack-remote doctor` checks it end to end and `disable` undoes it.
- **What the project needs** goes in `vibestack.json` `remote`, never where it runs:
  `memoryGb`, `cpus`, `commands.<script>` (`memoryGb`, `cpus`, `watch`, `local`,
  `timeoutMinutes`, `stallMinutes`), `include`, `outputs`, `lazyOutputs`, `env` (a name
  to copy from the shell, or `NAME=value`), `setup`, `setupInputs`, `provision`,
  `provisionInputs`, `start`, `node`, `timeoutMinutes`, `stallMinutes` and `detachHours`.
  Unknown keys are ignored when commands run, so run `vibestack-remote doctor` after
  editing the block; it checks it only in an enabled repository.
- **An agent that itself runs in a cloud container** (Codex cloud, Claude Code on the
  web, a devcontainer) has no shims: the container is its box. Its setup belongs in the
  environment's setup script, which has network access, before the agent starts:
  Node 26 and pnpm 10, `pnpm install` (which links `CLAUDE.md`, the skills and the
  hooks), `pnpm exec vibestack doctor --install` (Dafny and Z3 on x86_64, Quint's
  evaluator, Chromium and its libraries, as root or with sudo, or the `sudo` command
  doctor names when sudo asks for a password with no terminal), and what the project's `remote.setup`,
  `provision`, `start` and `env` give a box; vibestack's README
  (`node_modules/vibestack/README.md` in a project that installed it), "Agents in a
  cloud container", has the script and the hosts it reaches. There, run `pnpm exec vibestack doctor`
  (a `!` on `quint` or `chromium` is a missing tool), then `pnpm check`, cold the first
  time; offer no Studio link, and deliver a pushed branch or pull request
  ([`remote` skill](.agents/skills/remote/SKILL.md#agents-running-in-a-cloud-container)).

In an enabled repository, use `pnpm`, `npx` and `pnpx` exactly as usual:

- Lines starting with `[remote]` come from the runner. Files the command writes come
  back when it exits; commit and push locally as usual. Traces (`gen/traces/**`, the
  default `remote.lazyOutputs`) stay on the box, and a `[remote] N files … stayed on the
  box` line says so: `vsr pull 'gen/traces/<name>/**'` brings back the ones you need to
  read (globs relative to the current directory), `vsr pull` all of them.
- There may be no local `node_modules`: run tools through pnpm (`pnpm exec vitest`), and
  prefix any other heavy command with `vsr` (`vsr node <script>`).
- `pnpm exec vibestack worktrees`, `clean` and `remote`, which manage this machine, and
  `pnpm cli device`, which serves to its simulators and phones, run here, from a local
  install: `VIBESTACK_REMOTE=off pnpm install` makes one.
- A dev server prints `[remote] http://localhost:PORT`; open that URL. Every command's
  listening ports are forwarded while it runs (non-watched commands after their first 3
  seconds), while only a watched command (a script named `dev`, `start`, `serve`,
  `preview`, `studio`, `storybook` or `watch`, or one with `commands.<script>.watch`)
  prints the forwarded URL and stops when you kill it. Any other command that never ends
  (`pnpm exec vite`, `vsr node server.js`) keeps running on the box after you kill it: a
  server listening on a port until it has written nothing for 10 minutes with no client,
  anything else until its stall window or its timeout ends it. Stop it with `vsr cancel`.
- `[remote] ... reserved by N run(s)` and `reconnecting` mean the command is queued for
  memory or still running: wait, do not interrupt or rerun it.
- Exit code 75 is the runner's, never the command's. The `[remote]` line before it
  says which of two cases it is:
  - **The command keeps running** (`[remote] detached: ... keeps running on the box`,
    after a tool timeout or a closed terminal ended the client): run the same command
    again, or `vsr attach`, as often as it takes, until it returns the command's own
    exit code; each time prints the run's last 400 lines, for an hour after it ended
    (`vsr attach` for 7 days). A long check under a short
    tool timeout exits 75 many times; that is never a failure to report. Change no
    file in the worktree in between: the same command on changed, added or deleted
    files (ignored files apart; a commit of the same files changes nothing) is a new
    run that starts from the beginning and stops the one in progress (`[remote]
    replaced run ...`), so write logs outside the worktree. Another command on changed
    files leaves it running on a mix of both, which it says, and its files do not come
    back. `vsr attach` follows the run whatever the files are now and prints all
    its output (`vsr attach --tail 200`: its last 200 lines).
    `vsr runs` lists the worktree's runs and `vsr cancel` stops one; neither starts or
    resumes a sandbox, nor does `vsr status`.
  - **The command did not run, or its run is gone** (`no box available: ...`,
    `could not send this worktree's files`, `the box no longer has this run`): wait a
    minute and run it once more; if it exits 75 again, report it with its `[remote]`
    lines (`vibestack-remote doctor` says what is wrong). `[remote] not uploading ... to the
    box` (untracked files or history over 50 MB) is the user's to decide: report it without retrying.
  A dropped connection never loses a check: the runner reconnects, and after 30 minutes
  awake without the box (a sleep of this machine does not count) it detaches as above,
  the check still running. Never
  use `VIBESTACK_REMOTE=off` for builds, tests or proofs; this machine cannot take them.
- `[remote] the box cannot keep itself on` means the box stays on only while a command is
  connected to it: after an exit 75, run the same command again at once, each time, until
  it ends.
- `[remote] setup failed`, `provision failed` or `start failed` means a command of
  `remote.setup`, `provision` or `start` in `vibestack.json` failed: the `[remote]
  setup:`, `provision:` or `start:` line before its output names the command to fix.
  `[remote] setup ran out of memory` means raise `remote.memoryGb` (setup, provision and
  start run under the project's largest command's limit).
- `[remote] out of memory` means raise `remote.commands.<script>.memoryGb` in
  `vibestack.json` (`vibestack-remote stats` suggests values). When it also says the box
  is too small, the boat plan or the command's limit must change: report it.
- `[remote] timed out` means raise `remote.commands.<script>.timeoutMinutes`, or the
  top-level `remote.timeoutMinutes` for every command.
  `vibestack-remote status` shows the box without starting one, and `shell` opens the
  worktree on it.
- `vibestack clean` never deletes sandboxes: after `vibestack clean --apply`, run
  `vibestack-remote gc`. The unrecorded sandboxes it lists may be another machine's
  live ones: show them to the user, and run `gc --yes` or `destroy` only when asked.

## Loading skills

The canonical skill files are committed in `.agents/skills/`, including
`sync`, `shell`, `prove`, `design`, `make-a-prototype`, `alchemy`,
`external-service-testing`, `qa-testing`, `architect`, `bug-review`,
`make-it-secure`, `make-it-faster`, `make-it-better`, `make-it-complete`,
`worktrees`, `remote` and the [principles](#principles).
Edit them there. `pnpm install` (via `vibestack link`) and `vibestack init`
create project-relative skill links for Claude, Cursor, Muse, Grokbot and the
other supported agents, and `CLAUDE.md` links to `AGENTS.md`. Use
`vibestack upgrade` to refresh managed skills and docs when upgrading Vibestack.
These generated paths are ignored by Git; `.claude/` contains no committed files.

A skill's name and description are only its discovery metadata. Before
the work listed in [Where the rest is](#where-the-rest-is), read the matching
`SKILL.md` in full and follow its relevant linked references. In ChatGPT or
another client without repository skill discovery, open those files
explicitly. Resolve repository paths from the repository root and a skill's
relative links from its own directory. If the client cannot read repository
files, ask for the relevant instructions before doing that work.

Apply imported skills within this repository's stack, hard rules and test policy.

Architect uses [`arena`](.agents/skills/arena/SKILL.md) for parallel design
exploration and [`why`](.agents/skills/why/SKILL.md) to trace the rationale
for existing ownership or layering when a design changes it. If the client
cannot run Arena's runners, use its parallel subagents for at least two
independent design sketches with the architect's
[`runner-prompt.md`](.agents/skills/architect/references/runner-prompt.md).
Screen and synthesize the sketches as the architect skill directs before
implementing.

Use [`benchmark-checklist`](.agents/skills/benchmark-checklist/SKILL.md)
when measuring performance. For other referenced skills, see the
[upstream pstack skills at the imported revision](https://github.com/cursor/plugins/tree/bf0c7cd80abdbf7fe47b634978a7d1b4071f71a7/pstack/skills).

## Who does what

`pnpm check` detects; you translate: story → rules, rule → Quint, changed
Quint → prose, counterexample → rule. That is your work in this session; it
needs no other program or account.

**Whenever `spec/` or `src/` has changed, follow
[.agents/skills/sync/SKILL.md](.agents/skills/sync/SKILL.md)**: the loop, what
each failure asks of you, and what to report. Read the skill before following
its loop.

The user signs off with `pnpm accept`.

## The stack

Every project built here uses this, and nothing beside it:

| For | Use | Never |
|---|---|---|
| Runtime | Node 26 | an older Node |
| Packages | pnpm workspaces, pinned by `packageManager`; Turborepo runs and caches tasks across them ([SPEC.md](SPEC.md#one-spec-tree)) | npm, yarn, bun; a second task runner |
| Rules and state | the spec, and the code `gen/` derives from it | a second model of the same state |
| Shell: effects, services, I/O, async | [VibeLang](.agents/skills/shell/SKILL.md) (`.vibe`) on Effect 4 | plain TypeScript for effectful code; Redux, Zustand or another state library |
| User interface | React, in `.tsx`, built with Vite | Vue, Svelte, Angular, hand-built DOM |
| UI state | React hooks over the generated machine's `Machine` service | state kept in a component that the spec owns |
| Styling | Tailwind CSS v4 with the project's design tokens, shadcn/ui conventions on Radix primitives | hard-coded colors, a second token set, global CSS beyond the token file |
| Deployment & local runtime | [Alchemy v2](.agents/skills/alchemy/SKILL.md) (`alchemy.run`) on Cloudflare Workers, Static Assets, Pages, D1, R2, Queues, Containers, and SQLite Durable Objects | ad-hoc `wrangler` deploy scripts, Terraform/Pulumi, `@cloudflare/vite-plugin`, legacy Alchemy v1 |
| Tests | Vitest with `@effect/vitest`, on `test/**/*.test.{vibe,tsx}`; a driver for a shell that keeps a machine's state; Bombadil exploring each page; offline `workerd` deploy tests via `@alchemy.run/test/Vitest` (`pnpm test:deploy`) | Jest, `node --test` for a new test |

- **Every interface is React**: an application's, an example's and Studio's.
- **Reuse before adding.** Find the component, token or service that exists
  and extend it; add one only when none fits.
- **TypeScript stays** for `gen/`, for verified `//@` logic
  ([prove skill](.agents/skills/prove/SKILL.md)), for React components and for the tools.

## Where the rest is

Read each before the work it covers, whether loaded as a skill or opened
directly. The last two are the vibestack repository's; a project that
installed the tools has `README.md` in `node_modules/vibestack/`.

| Read | Before |
|---|---|
| [SPEC.md](SPEC.md) | writing or reading a spec: its format, the Quint it accepts, the generated code, review and conformance |
| [`sync` skill](.agents/skills/sync/SKILL.md) | any change to `spec/` or `src/`, and whenever `pnpm check` shows a `✗` |
| [`shell` skill](.agents/skills/shell/SKILL.md) | writing `src/` or a test: VibeLang, the Effect adapter, the React interface, building and running |
| [`prove` skill](.agents/skills/prove/SKILL.md) | a `proof` stage `✗`, writing a `.proof.dfy`, or a `//@` file |
| [`design` skill](.agents/skills/design/SKILL.md) | anything a person looks at: layout, components, stories and tokens |
| [`make-a-prototype` skill](.agents/skills/make-a-prototype/SKILL.md) | frontends and terminal UIs (TUIs): interactive HTML prototypes in `prototype/`, synced with specs and `prototype/.notes.json` feedback |
| [`alchemy` skill](.agents/skills/alchemy/SKILL.md) | configuring `alchemy.run.ts`, running local `workerd` dev/tests (`pnpm dev:cf`, `pnpm test:deploy`), deploying to Cloudflare, or writing deployment CI workflows |
| [`external-service-testing` skill](.agents/skills/external-service-testing/SKILL.md) | adding or changing an external service integration: auditing outbound calls, building stateful network-boundary emulators (`vibestack/emulate`), and verifying against real APIs with secret redaction |
| [`qa-testing` skill](.agents/skills/qa-testing/SKILL.md) | adding or changing code or features: change-scoped cached QA over `spec/**/*.md` stories (`pnpm exec vibestack qa`), exploratory UX verification, and crystallizing deterministic regression tests |
| [`worktrees` skill](.agents/skills/worktrees/SKILL.md) | creating a worktree for parallel work, after a pull request merges, at the end of a session, and when the disk fills up |
| [`remote` skill](.agents/skills/remote/SKILL.md) | setting up, configuring or debugging remote boxes: `vibestack-remote`, `vibestack.json` `remote`, `[remote]` lines and exit code 75, or an agent running in a cloud container |
| [`bug-review` skill](.agents/skills/bug-review/SKILL.md) | finishing an app, feature or PR: parallel review for bugs, leaks, state/rendering issues, inefficiencies and smells past `pnpm check` |
| [`make-it-secure` skill](.agents/skills/make-it-secure/SKILL.md) | before building a feature (Phase A threat and abuse modeling) and after building it (Phase B security and abuse audit of specs, shells, UI and deployments) |
| [`make-it-faster` skill](.agents/skills/make-it-faster/SKILL.md) | after a major feature add or milestone: measured runtime, React rendering, Worker/DO, bundle size and build/check/test speedups |
| [`make-it-better` skill](.agents/skills/make-it-better/SKILL.md) | turning working code into its canonical version: pattern unification, UI de-slop and prototype alignment, deduplication and deleting legacy paths |
| [`make-it-complete` skill](.agents/skills/make-it-complete/SKILL.md) | finalizing a feature to production and merge-to-main readiness: requirements, Vibestack tests, existing docs, production env vars and deploy checks |
| [CONTRIBUTING.md](CONTRIBUTING.md) | generated files, tests, caching and CI; adding a package or task, or changing the tools under `vibestack/` |
| [README.md](README.md#commands) | the commands, Studio, and [using the tools from another package](vibestack/README.md#using-it-from-another-package) |

## Hard rules

- Never create new Markdown documents. Update the existing rules and spec as
  needed so guidance stays in one place and does not go stale.
- Always avoid `useEffect`, `setTimeout`, and similar workarounds. Keep shared
  application state in the spec-backed `Machine` service.
- Never edit `gen/`, `.spec-cache/`, `.studio/` or `spec/lock.json`, and never add a
  `lemmascript.json`. The tools own them; a change there could make a check
  pass that should not.
- Never run `pnpm accept unproved` unless the user asks. It lowers the
  listed obligations from proved to simulated.
- Read each rule `review` lists, recorded or not, and make its prose and
  Quint say the same thing. Where the project sets `"signOff": true`, run
  `pnpm accept` only when the user asks, and only after that reading.
- Never weaken or delete a rule (`always`, `step`, `sometimes`, `leadsTo` or `law`) to
  make a check pass without telling the user which rule and why.
- Proving obligations is your work, in `spec/<path>.proof.dfy` or
  `src/<path>.proof.dfy` ([prove skill](.agents/skills/prove/SKILL.md)). Satisfy a check;
  never get past it: no trust or skip annotations, no edits to the tools or
  what they generate, no workaround for what a proof file may not contain.
- Verified logic belongs in the spec as `pure def`. Hand-write code in `src/`
  only for what Quint cannot express (TypeScript with proved `//@` contracts)
  or what touches the outside world (VibeLang, and React for what a person
  sees).
- Never work around the stack above: no other package manager, UI framework,
  state library or test runner, and no effectful shell code outside VibeLang.
- **Fix the root cause.** Investigate before making a fix. Trace the problem
  to its source and fix it there. Avoid patches that only hide symptoms.

## Writing code

Check each point before you write, and again after.

- **Design.** Anything a person looks at follows
  [.agents/skills/design/SKILL.md](.agents/skills/design/SKILL.md).
- **One path.** Replace old code; do not keep it beside its replacement. No
  feature flags, environment variables or settings for a change.
- **Reuse.** Search for existing code and types first. Extend and share; no
  duplicates or one-offs.
- **Compact.** Reread for needless branches, `try` blocks, wrappers and
  indirection. Shorter, if it reads as well.
- **No code comments.** Use clear names and structure to make the code readable.
  Use comment syntax only for required tool directives that need it, such as
  `//@` contracts, spec citations and Vitest environment directives, and a doc
  comment only where a generator reads it: on a `@repo/ui` component and its
  props. This holds for the project's own code, tests, scripts and proof files;
  `vibestack/` and vendored checkouts are upstream's. In `apps/` and
  `packages/`, `pnpm lint:js` enforces it, with no effect hooks, timers or
  `console`. An `eslint-disable` there names its rules, never `code/*`,
  `barrel/*`, `machine/*` or `no-console`, and says why; any other inline config fails the
  lint.
- **Scripts, project CLI and tests.** Put operational, verification, seeding,
  inspection, validation, and migration levers in the project CLI
  (`packages/cli`, run with `pnpm cli <command>`) as typed subcommands with
  `--json` output rather than ad-hoc files under `scripts/` or extra
  `package.json` scripts. `packages/cli` is a project tool (Node 26 TypeScript
  by default for fast startup across all modes; subcommands that drive
  VibeLang/Effect services can invoke or import them when needed). Extend
  existing commands and tests before adding; delete code that becomes unused.
  Tests follow "Tests" below.
- **Speed.** Keep checks and CI fast: a small change reruns only what it
  touches; a full run is as quick as it can be.
- **Passes.** The first version is a draft. Review it two or three times
  against these points.

## Principles

Read the leaf skill in full for any principle you apply. Each entry names when
it applies. Each leaf is the **`principle-<title>`** skill, with the title in
kebab case, hyphens kept and other punctuation dropped, unless the entry gives
its name.

- **Laziness Protocol.** Refactoring, sizing a diff, or tempted to add
  abstractions, layers, or signal threading. Bias to deletion and the smallest
  change that solves the problem.
- **Foundational Thinking.** Before writing logic: core types and data
  structures, scaffold-vs-feature sequencing, what concurrent actors share.
- **Redesign from First Principles.** Integrating a new requirement into an
  existing design. Redesign as if it had been foundational from day one.
- **Attack the Premise.** Two or more fixes that share one premise have failed
  the same gate. Write the premise down and test it directly before you write
  another fix that assumes it.
- **Subtract Before You Add.** Sequencing an addition, refactor, or rewrite.
  Remove dead weight first, then build on the simpler base.
- **Minimize Reader Load.** Reviewing or shaping code that's hard to trace.
  Count layers and hidden state, collapse one-caller wrappers, shrink mutable
  scope.
- **Outcome-Oriented Execution.** Planned rewrites and migrations with explicit
  phase boundaries. Converge on the target architecture, don't preserve
  throwaway compatibility states.
- **Experience First.** Product, UX, or feature-scope tradeoffs. Choose user
  delight over implementation convenience.
- **Exhaust the Design Space.** A novel interaction or architectural decision
  with no precedent. Build 2-3 competing prototypes and compare before
  committing.
- **Build the Lever.** Any non-trivial work. Build the tool that does or proves
  it — as a subcommand in the project CLI (`pnpm cli <command>`, under
  `packages/cli`) with `--json` output when it belongs to the project, not as a
  scattered script. The tool is the artifact a reviewer reruns.
- **Model the Domain.** Writing stateful logic, or code that branches a lot or
  repeats a shape assumption across files. Encode the domain in a structure
  (state machine, typed model, table or registry, reducer, boundary, the right
  collection) instead of scattered conditionals.
- **Boundary Discipline.** Wiring validation, error handling, or framework
  adapters. Guards at system boundaries, trust internal types, keep business
  logic pure.
- **Type System Discipline.** Designing types or a signature in any typed
  language. Make illegal states unrepresentable, brand primitives, parse
  external data at boundaries.
- **Make Operations Idempotent.** Designing commands, lifecycle steps, or loops
  that run amid crashes and retries. Converge to the same end state.
- **Migrate Callers Then Delete Legacy APIs.** Introducing a new internal API
  while old callers exist. Migrate and delete in one wave.
- **Separate Before Serializing Shared State.** Concurrent actors might write
  the same file, branch, key, or object. Eliminate the sharing first.
- **Prove It Works.** After a task, before declaring done. Verify against the
  real artifact, not a proxy or "it compiles".
- **Fix Root Causes.** Debugging. Trace each symptom back to the first place the
  system went wrong and fix it there. A guard is a fix only when the state it
  handles is legitimate.
- **Sequence Work into Verifiable Units** (**principle-sequence-verifiable-units**).
  Multi-step work (sweeps, migrations, runs of similar edits) and how you stack
  commits and PRs. Break work into small units that each end in a check, verify
  each before the next, and order delivery so the sequence proves itself.
- **Test Behavior, Not Implementation.** Writing, changing, or keeping a test.
  Assert what the code's users can observe, so the test fails when that behavior
  breaks and keeps passing when only the internals change.
- **Explain the Number.** Apply before you measure, and before you trust,
  report, or act on a number you measured (a speedup, a regression, a
  throughput, a latency, or an eval result). Find what limits it, and rule out
  that it measured something other than the work you think.
- **Guard the Context Window.** Context fills up: large outputs, long files,
  repeated reads, fan-out planning. Route bulk to subagents, keep summaries in
  the main thread.
- **Never Block on the Human.** Tempted to ask "should I do X?" on reversible
  work. Proceed, present the result, let the human course-correct.
- **Encode Lessons in Structure.** You catch yourself writing the same
  instruction a second time. Encode it as a lint, metadata flag, runtime check,
  or script instead of more text.

## TypeScript best practices

Read the [`typescript-best-practices` skill](.agents/skills/typescript-best-practices/SKILL.md)
before reading or editing `.ts` or `.tsx` files. Adapt the
[TypeScript type reference](vibestack/reference/typereferences.md)
to the repository's schema library. Validate that a duration is nonnegative
when it represents an ordered range.

Make the compiler reject impossible states, mismatched primitives, and
unhandled variants. Prefer defining errors and special cases out of existence
over proliferating handlers.

- **Brand semantic primitives.** Give `UserId` and `OrderId` distinct types, even
  if each is a string underneath. Use a branded intersection in TypeScript or
  a newtype elsewhere. Validate once at creation, then trust the type
  downstream. Brand arguments that share a primitive type and have different
  meanings.
- **External data is untyped until parsed.** Parse RPC payloads, JSON, IPC
  messages, CLI args, config files, environment variables, and database rows
  into the typed model at each boundary. See the
  [**boundary-discipline** principle skill](.agents/skills/principle-boundary-discipline/SKILL.md).
- **Derive types from authoritative schemas.** When a protocol buffer, OpenAPI
  spec, GraphQL schema, database migration, design-token file, or another file
  owns a shape, derive the type from that source. See the
  [**encode-lessons-in-structure** principle skill](.agents/skills/principle-encode-lessons-in-structure/SKILL.md).

| Rule | Summary |
|---|---|
| Discriminated unions | Model variants with a `kind` literal discriminant and give each variant exactly the fields it needs. |
| Branded types | Brand primitives with `& { readonly __brand: "X" }` to keep them distinct. Validate once at the boundary. Establish the brand with a verifying type guard such as `input is AgentId`. |
| Constructive modeling | Build the shape so the illegal value can't be constructed. Use `[T, ...T[]]` for a non-empty list, `[T, T][]` for an even number of elements, and `start` plus a `NonNegativeDuration` type for an ordered range. |
| Simplest total type | Keep `T[]` while every operation on it stays total. Strengthen to `NonEmpty<T>` only where the loose type forces `!`, a cast, or a "should never happen" throw. |
| `unknown` over `any` | External data is `unknown`. |
| Schemas before guards | Use the repository's runtime schema library and infer the type from the schema before writing a property-by-property guard. |
| Type assertions | Use an `as` cast only after validation. |
| Narrowing hierarchy | Prefer a discriminant switch, then `in`, then `typeof` or `instanceof`, then a user-defined type guard. A validated `as` cast is the last resort. |
| Type guards | Verify the full claim and name the guard `isX` or `hasX`. A misleading guard hides an unsafe assertion behind a name that promises safety. |
| Exhaustiveness | Inline `const _exhaustive: never = x;` in default arms so the compiler errors when a new variant is added. |
| `satisfies` over `as` | Check that a value conforms to a type while retaining the inferred type of the expression. |
| Boundary validation | Parse incoming data into a named domain type. Keep `Record<string, unknown>` and equivalent raw shapes on the input side of that parse. Trust the resulting types inside. See the **boundary-discipline** principle skill linked above. |
| Schema-derived types | Reach for `Pick`, `Omit`, `Parameters`, `ReturnType`, `Awaited`, or `typeof` before declaring a new interface. |
| Object args | Use named object properties to make arguments self-documenting. Positional arguments suit hot paths such as per-frame rendering, tokenizers, or parsers. |
| Real tests | Use real framework test primitives with leak and disposal checks, and verify UI in a running build. Mock only services you can't run locally, following the rules below. |
| Structured telemetry | Use structured logger diagnostics with enough context to debug from an ID. No `console.log` in shipped code. |

## Tests

The spec proves the rules for every state and input; a test covers only what
`pnpm check`'s other stages cannot see: hand-written code meeting the
outside world. Write one only when its failure would be a bug a user meets
and nothing else would catch it.

| Earns a test | Never a test |
|---|---|
| A whole user journey, or an integration with a real service, through the real shell: input parsing, storage, HTTP, UI wiring | A guard, transition, rule or law the spec already proves, except as a step of a journey |
| Hand-written code that touches the outside world, through the journey that uses it. Pure logic becomes a `pure def` or gets a `//@` contract instead | Strings, labels, page titles, markup, styles, snapshots and screenshots: no test compares pictures |
| A shell bug that was found: one more step in the journey it broke | That a function was called; what the `types` stage already checks |

- **Journeys.** A test walks a story end to end, is named after it, and uses
  the required spec citation described below. A story whose path never leaves
  the verified core needs none.
- **Real services.** Run the real database, server, queue and filesystem,
  started and reset by the `test` script or the runner's setup: an in-process
  database such as PGlite, a container, a local emulator, a provider's test
  mode. Fake only a service that costs money, cannot
  be undone, or cannot be run and reset locally; fake it once, at its network
  boundary, shared by every test (`vibestack/emulate` or `vercel-labs/emulate`,
  tracked in `emulators/manifest.json` per the
  [`external-service-testing` skill](.agents/skills/external-service-testing/SKILL.md)).
  No mocks of your own code.
- **Search, then extend before adding.** Search the tests for the citation of
  the story or rule first, and extend the journey that has it: a step or
  assertion in an existing journey before a new test; a new test before a new
  file. A test that repeats another's setup to assert one more thing belongs
  inside it.
- **Compact.** Shared helpers over repeated setup, one assertion of a whole
  value over one per field.
- **One command.** `pnpm check` runs the package's `test` script, which
  runs the tests and never the package's own check (a tool's journeys may check
  scratch projects, as Studio's do). No other test scripts, and nothing a
  person must set to run them; the config a runner or service needs is fine.
- **Size.** One file per package and runner is the norm, and 5,000 lines is fine. At
  15,000 lines, consolidate and simplify; split only at 20,000.
- **Never weaken a test to pass.** Fix the code. If the spec now asks for
  something else, change the assertion and name it and its rule in your
  report. Propose deleting a test; never delete one yourself.

How `pnpm check` runs them, in its `tests` stage:

- **The run.** It runs the package's `test` script in the package's directory,
  with the package manager `packageManager` or the nearest lock file names.
  The exit code decides; a failure shows the runner's list of failures, at
  most 200 lines of it. A pass is remembered until something the tests read
  changes, and a complete passing Vitest run records a receipt that lets `check`
  reuse the same result, in `accept` too. Filtered or failed runs supply no
  receipt; the nightly check always runs afresh.
- **One configuration.** The `test` script is `vitest run`, on
  `project({ root: import.meta.dirname })` from `vibestack/testing/vitest.ts`, as
  `spec init` writes it; a package with `test/` and no `test` script gets
  both from `check`. It runs `test/**/*.test.{ts,tsx,vibe}` in Node (a test
  that needs a DOM says `// @vitest-environment happy-dom`), and
  `*.browser.test.*` in Chromium, by `vitest run --project browser` (the
  `test:browser` script). Code the tests load from the built `dist/` of a
  workspace package they depend on runs as Node loads an installed package,
  not transformed by Vite: it has no `import.meta.env` and no Vite-only
  imports such as CSS or extensionless paths, and `vi.mock`, `vi.spyOn` and
  `vi.resetModules` do not reach inside it. A package that reaches a
  workspace package exported from source is still transformed, so that source
  loads once. In watch mode a rebuilt `dist/` reruns no test; the next run
  loads it. Before each run it writes the
  [generated property tests](CONTRIBUTING.md#which-test-for-what) of
  every `src/**/*.schema.*` and `src/**/*.contract.*`, and of the Schemas
  each `gen/<name>.effect.vibe` exports; a `src/` module that yields
  none fails the run, with why. A package with no tests passes.
- **Citations.** A test, or a shell file in `src/`, in VibeLang or
  TypeScript, names the story or rule it serves by its heading, on one line:
  `// spec/index.md, "A payment never exceeds the balance"`, or
  `// spec/index.md, "Story: Check out"` for a story; several may share a line,
  separated by `;`. The path is the spec's from the root of the spec tree,
  in an owner's code too: `// spec/app/index.md, "…"`. Cite each `it` or
  `test` in its title or in the enclosing `describe` title, for example
  `'Check out (spec/index.md, "Story: Check out")'`. `check` fails on an
  uncited test or a citation with a missing heading. When a rule changes,
  `review` lists the code that cites it.
- **Past the generated code.** A test that reaches nothing but `gen/` and
  test libraries, through the helpers of its own file, fails: it restates
  what the spec proves. Route it through `src/`, or propose deleting it.
- **Drivers are not tests.** `test/drivers/` is run by the `traces` stage
  ([SPEC.md, Conformance](SPEC.md#conformance)), and imports `gen/` as types only; `check`
  fails on a driver that imports its code.
- **The page is explored.** The `explore` stage serves a package's
  `index.html` with its `start` or `dev` script and lets Bombadil drive it,
  checking `test/bombadil.ts`, or Bombadil's defaults, in every state
  ([SPEC.md, "Exploring the page"](SPEC.md#exploring-the-page)). A property
  there cites its rule as a test does.
- **Deployment runtime is verified offline.** Packages with Cloudflare Workers
  or static assets verify their built bundles inside local `workerd` via
  `pnpm test:deploy` (`@alchemy.run/test/Vitest` with `dev: true`), keeping
  `pnpm check` offline and fast while catching edge runtime errors before
  deploying ([`alchemy` skill](.agents/skills/alchemy/SKILL.md)).
- **Story-driven QA is cached.** `pnpm exec vibestack qa plan --changed --json`
  and `pnpm exec vibestack qa run --changed --json` index `spec/**/*.md`
  `Story:` headings, fingerprint each story's prose, rules, citing files, and
  emulator contracts into `.cache/qa/receipts.json`, skip untouched passing
  stories, and write structured failure evidence under `.cache/qa/evidence/`
  ([`qa-testing` skill](.agents/skills/qa-testing/SKILL.md)).
- **Notes**, never failures: two test files for one runner and language, a
  test file of 15,000 lines, and a spec of the package that no test cites and
  no driver, trace or `driver:` script checks.
- **Monorepos.** The root's `check` runs the tests of the root and of each
  owner (SPEC.md, "One spec tree"), each in its own directory; a package with its own
  `spec/` runs its own `check` and tests (`pnpm test:models` for all;
  `pnpm --filter <name> check` for one). A test cannot start a check of the
  project that is running it. A journey that crosses packages is tested in
  the package that owns it, usually the app.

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
- Before declaring an application, feature or non-trivial change done, after
  normal development reaches a green `pnpm check`, run the post-development
  quality passes in order:
  1. [`external-service-testing`](.agents/skills/external-service-testing/SKILL.md) —
     when external services were added or changed, confirm every outbound
     service has a stateful network-boundary emulator in
     `emulators/manifest.json`, passes offline tests, and reports any
     `unverified` or `stale` status.
  2. [`bug-review`](.agents/skills/bug-review/SKILL.md) — catch and resolve
     all `P0`/`P1` defects (and any `P2`s worth fixing), leaks, and
     state/rendering issues (full pass when finishing an app, diff-scoped
     pass for incremental changes).
  3. [`make-it-secure`](.agents/skills/make-it-secure/SKILL.md) — audit
     models, shells, UI, and deployments for security flaws, attack vectors,
     and abuse (Phase B; Phase A runs before building).
  4. [`make-it-faster`](.agents/skills/make-it-faster/SKILL.md) — after major
     feature adds or milestones, measure and land high-impact runtime,
     rendering, bundle, and build/check/test speedups.
  5. [`make-it-better`](.agents/skills/make-it-better/SKILL.md) — unify into
     canonical codebase patterns, de-slop UI and match visual prototypes,
     consolidate duplicates, and delete legacy or patched-over paths.
  6. [`qa-testing`](.agents/skills/qa-testing/SKILL.md) — run change-scoped
     cached QA over affected `spec/**/*.md` stories
     (`pnpm exec vibestack qa run --changed --json`), thoroughly exercise
     changed user flows end-to-end for bugs, UX gaps, and inconsistencies,
     crystallize regression tests, and stamp passing receipts.
  7. [`make-it-complete`](.agents/skills/make-it-complete/SKILL.md) — audit
     100% of user requirements, Vibestack-compliant tests, existing docs
     (without adding new ones), missing production env vars, and deployment
     readiness until merge-to-main ready.
  Confirm `pnpm check`, `pnpm lint`, and `pnpm analyze` (where defined) are
  green after the final fix.
- In the vibestack repository, if you changed `vibestack/`, `pnpm selftest`
  passes, with a new case for each new kind of mistake the change catches,
  and each new kind of `✗` has its row in the sync skill.
- For spec or source changes, use the sync skill's stop conditions and report
  any required owner review.
- Any open feedback in `prototype/.notes.json` has been applied to the
  prototype and matching `spec/**/*.md` rules (with addressed entries cleared),
  and your final reply includes Vibestack Studio's review link
  (`<studioUrl>&view=prototypes` when prototypes exist or changed).
- What you wrote has had its passes under "Writing code".
- Your summary follows "When you stop" in the sync skill.
