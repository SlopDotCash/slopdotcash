# Contributing

Slop's product requirements start at [spec/index.md](spec/index.md). Read the
[migration record](docs/migration.md) and preserved Slop policies before
choosing work. This branch is in the implementation phase (the owner issued the
implementation task on 15 November 2026). Changes here implement the accepted
requirements; the specification rules still bind, and a requirement changes only
through its spec.

GitHub remains the authority for work and repository permissions. D1 remains
the only project inventory. Preserve immutable history, private-report access,
write-only trace bodies, exact attribution, financial states and the narrowly
scoped service signers. The user confirmed that new project closure consent
starts unchecked.

Only project owners and maintainers open issues. Implementation changes
cite the owning specification and observable acceptance evidence. UI changes
require the approved requirement or reproduced broken flow and its required
browser evidence. Provider-backed behavior requires real provider calls and
affected agent-client coverage. The retained source policies describe those
acceptance obligations in full.


Every contributor, person or agent, reads [AGENTS.md](AGENTS.md) in full before any work, and the skill or file its ["Where the rest is"](AGENTS.md#where-the-rest-is) names for the work at hand.
Starting a project from the template is [the Vibestack guide](vibestack/README.md).
Everything is built on [the stack](AGENTS.md#the-stack): Node 26, pnpm, VibeLang on Effect for the shell, React for every interface.

## Pull requests

Pull requests target `develop`.

### Before you open a pull request

- Reproduce a defect in a supported flow or cite a requested outcome in the
  [Slop specification](spec/index.md). Show the result and the checks below.
  A missing test file, a coverage number or a hypothetical edge case alone
  does not establish a defect.
- Search for existing work first. Extend your open PR for the same outcome.
  If 100 cases expose the same parsing bug, fix the shared parser and cover
  those cases together. Keep unrelated work separate.
- Count your open PRs in this repository, including drafts. **At 50, stop
  opening PRs.** This applies to all outside contributors, regardless of
  prior merges. Only repository owners, active members of the owning
  organization and contributors with write, maintain or admin access are
  exempt. The repository workflow closes only the new overflow PR, even
  when submitted directly on GitHub. Consolidate related work in an existing
  PR or ask a maintainer to reconsider in a comment on the closed PR.
  The limit carries no Points debit and is separate from Slopbot.
- Follow the current target branch and the [Slop contributor
  workflow](https://slop.cash/contribute/SKILL.md) for automated Slop work.
  Custom submission prompts, scheduled PR loops and parallel submissions
  that bypass these checks are prohibited. Follow up on CI and feedback on
  the same PR, or withdraw it if you cannot finish.

Maintainers may close unsupported, duplicate, fragmented, over-limit or
abandoned submissions. For an eligible, authenticated Slop submission, a
confirmed spam finding can cost 30 Points and a clear violation of a
quoted rule can cost 10 under the [penalty table](spec/slopbot/categories.md).
A delay, volume or a closure alone costs no Points. To challenge a Slopbot finding,
comment `/slopbot appeal` followed by the reason and supporting evidence.

### Target and verification

The proposed merge must fully implement and integrate the top-level
stories and models in [spec/index.md](spec/index.md) and its linked specs.
Match each change to the exact behavior defined by its owning stories, rules
and models. Cite those headings in the pull request and verify the behavior
through the real application entry points and any affected subsystem
boundaries. Follow [SPEC.md](SPEC.md) when changing a requirement and obtain the
required owner review.

- **Code changes.** Demonstrate the before-and-after results on the base and
  proposed revisions using the same scenario and inputs. Include reproduction
  steps or commands and the observable results in the pull request.
- **UI changes.** Attach before-and-after screenshots of the same affected
  flow in a running build, along with any video and browser evidence required
  for that flow.
- **Every pull request.** Run the full `pnpm verify --continue` suite, including
  for documentation changes. The suite covers Quint checks and replay, Dafny
  proofs, Bombadil exploration, unit, integration and browser tests,
  conformance, type checks, lint and analysis.
  Record the commands and results for the proposed revision. Merge only when
  100% of required checks pass. Resolve any failed, skipped or incomplete
  required checks before merging.
- **Review the diff.** Remove dead or duplicate code, unnecessary files and
  temporary artifacts. Satisfy all [Vibestack requirements](SPEC.md), the
  [repository rules](AGENTS.md#hard-rules) and the
  [TypeScript conventions](AGENTS.md#typescript-best-practices) before merging.

## Evidence

Include an `## Evidence` section in the pull request body (outside code fences)
with one line per applicable field and inspectable results:

- `Change types:` comma-separated list from `docs`, `non-ui`, `ui`,
  `performance`, `hardware` (`docs` stands alone for documentation-only changes)
- `Test results:` commands run (including `pnpm cli pr-gate` and
  `pnpm verify --continue`) and concrete results
- `Proof of change:` reproducible before-and-after result or owning spec
  requirement and observed outcome
- `Runtime logs:` concrete logs or checkable HTTPS link for `non-ui` changes
- `UI video:` checkable HTTPS before-and-after video link for `ui` changes
- `UI screenshots:` checkable HTTPS before-and-after screenshots for `ui`
  changes
- `Benchmarks:` matched base/head workload measurements for `performance`
  changes
- `On-device testing:` physical device, build and observed result for
  `hardware` changes

## The monorepo

| Path | Holds |
|---|---|
| `apps/` | deployable Slop applications: `@repo/app` (route shell), `@repo/backend`, `@repo/contributor`, `@repo/fees`, `@repo/operations`, `@repo/points`, `@repo/security`, `@repo/settlement`, `@repo/slopbot` |
| `packages/` | what applications share: `@repo/frontend` (pages, reads and actions), `@repo/ui` (components), `@repo/design-system` (tokens), `@repo/contracts` (EVM and Solana escrow), `@repo/platform` (runtime primitives), `@repo/ports` (service boundaries), `@repo/cli` (project CLI) |
| `vibestack/` | the tools: the `spec` command, Studio, and what any project uses but does not own (`vibestack/testing`, `vibestack/design`, `vibestack/stories`) |
| `vibestack/examples/` | standalone projects, each with its own install; never part of the workspace |

The specs of every package are in the one tree at the root ([SPEC.md, "One spec tree"](SPEC.md#one-spec-tree));
[Architecture](#architecture) maps what is generated from what, which test is for what, and the
budgets and CI.

A package states what it offers in `exports`; import a package by name, never by a path into its `src/`. Domain code
does not import React, and a UI package holds no business rules. A shared type lives with the contract that owns it.

| Command | Does |
|---|---|
| `pnpm dev` | Studio, and every package's `dev` script beside it |
| `pnpm quick` | the fast local check: types, tests, ESLint and Stylelint, in every package |
| `pnpm verify` | in one local run, everything CI checks: build, types, tests, browser tests, every `check`, lint, `pnpm analyze` over this project's packages, and `pnpm formal:check` |
| `pnpm all <task>…` | one or more kinds of task in every package: `pnpm all build typecheck test` |
| `pnpm test:browser` | the browser tests |
| `pnpm test:models` | every workspace `check`: the root's, which is its owners' too, and Studio's |
| `pnpm lint` | ESLint and Stylelint (`pnpm lint:js`, `pnpm lint:css` for one) |
| `pnpm analyze` | Knip (unused files, exports, dependencies), Madge (import cycles) and jscpd (duplicated code) |
| `pnpm check`, `pnpm gen`, `pnpm build`, `pnpm typecheck`, `pnpm test` | this package's own, here as in every package: at the root, the root project and the tools |

Turborepo (`turbo.json`) orders tasks and reuses results whose inputs match
([Caching](#caching)). An edit anywhere in the root spec tree changes the
generation task's key and the keys of the tasks that name it, the tests
among them. A package's `build` and `typecheck` key on generated bytes
instead: the files in their own `gen/` (`dependencyOutputs` of `gen`), and
their workspace dependencies' through `^build`, so an edit that leaves those
files unchanged reruns neither. `@repo/ui`'s typecheck and Studio's tasks
take `packages/ui/gen/` from the root's generation directly, since
`@repo/ui`'s `gen` is the stories check, and `@repo/frontend`'s build, and
through it `@repo/app`, waits for `@repo/ui#typecheck`.
`check` always runs and reuses individual stages through `.spec-cache/`.

A package joins by having a script named `gen`, `build`, `typecheck`, `test`,
`test:browser` or `check`. Product packages wait for root generation through
their own `gen`, which has no script except `@repo/ui`'s stories check. Slop's
shared UI reads generated models, so Studio's build and validation need
root generation as well as Studio's own spec. Studio's tests wait for its
page build and include the `vibestack/fixtures/` they read. The design-token
build and native contract build and test have independent input sets. The root's
`check` rewrites its owners' `gen/` too, so it waits for their tasks: name each owner's in `//#check` of `turbo.json`,
as `@repo/app`'s are. `pnpm lint:js` on its own needs what `gen` and `typecheck` write (`gen/`, `.vibe/declarations`);
`pnpm lint` runs them first. A package's `build` and `typecheck` both write its `.vibe/declarations`, so its `typecheck`
waits for its `build`; `@repo/app`, which no package builds on, orders them the other way, so types never build it.
`pnpm all //#analyze` also runs or restores the application and Studio generators,
the UI stories and the design theme before analysis reads their outputs.

A package's `build` and `typecheck` otherwise read its own directory and the declared workspace builds. Add any
new read outside those inputs to the package's task in `turbo.json`, as `@repo/slopbot#build` adds `migrations/`.
## Changing the tools

| File | Role |
|---|---|
| `vibestack/spec.ts`, `vibestack/pipeline.ts` | the `spec` command, and the pipeline it runs |
| `vibestack/config.ts` | `vibestack.json` and `package.json#vibestack` configuration (`mode`, `spec.exclude`, `spec.owners`, `cacheDir`, `stages`, `signOff`) |
| `vibestack/commands.ts`, `vibestack/tasks.ts`, `vibestack/toolchain.ts` | CLI dispatch (`studio`, `ci`, `doctor`, `upgrade`, `emulate`, `qa`, `device`, `mutate`, `package`), Turborepo task runner, and toolchain resolution |
| `vibestack/doctor.ts`, `vibestack/upgrade.ts`, `vibestack/worktrees.ts`, `vibestack/guard.ts` | `vibestack doctor [--install-dafny \| --install]`, `vibestack init`, `vibestack link`, `vibestack upgrade`, `vibestack worktrees`, `vibestack clean`, and agent pre-tool hooks |
| `vibestack/memory.ts`, `vibestack/memory-preload.ts` | cgroup/memory-limit awareness for bounding concurrent child processes |
| `vibestack/targets/`, `vibestack/lint-polyglot.ts`, `vibestack/mutate.ts`, `vibestack/package.ts` | polyglot target backends (TypeScript, Rust, Python, Solidity, Solana, Swift, Kotlin), polyglot linting, mutation checking, and packaging |
| `vibestack/device.ts`, `vibestack/device-web.ts`, `vibestack/device-native.ts` | LAN/simulator/emulator device serving and Capacitor/Tauri/UniFFI runners |
| `vibestack/remote/` | optional remote-box runner (`vibestack remote`) |
| `vibestack/emulate/`, `vibestack/qa/`, `vibestack/redact.ts` | stateful external-service emulation (`vibestack/emulate`), cached story-driven QA (`vibestack/qa`), and shared redaction |
| `vibestack/vite.ts` | `vibestack/vite`: composable Vite dev plugins (`vibestackVite`, `vibelangHmrGuard`, `designTokens`, `mobileHmr`) |
| `vibestack/machine.ts` | `gen/_machine.ts`, a copy in each package's `gen/`: what its generated machines share when the program runs, the proof of an accepted event (`Accepted`, made by `prove`), receipts (`fileReceipt`, `fileDebt`), an instance of a kind with its package's filers (`Bound`), senders (`Sender`, made by `authenticated`), the brand of a secret (`Secret`, made and read by generated code alone) and that of a checked value (`Checked`, given by a spec predicate `valid…`) |
| `vibestack/alchemy.ts` | `vibestack/alchemy`: zero-dep Node 26 helpers for Alchemy v2 |
| `vibestack/formal.ts` | `vibestack/formal`: `check`, `conformance`, `explore`, `precomputeSimulations`, `prepareSimulationReceipts`, `readSpecs`, `withFormalCache`, `show` |
| `vibestack/parse.ts`, `vibestack/review.ts` | literate specs and the review ledger |
| `vibestack/cache.ts`, `vibestack/run.ts` | stage caches and bounded tool execution |
| `vibestack/units.ts`, `vibestack/simulate.ts` | generation, proof units, simulation and replay |
| `vibestack/util.ts` | source discovery, package fingerprints and citations |
| `vibestack/testing/check.ts` | the `tests` stage and the rules it holds tests to |
| `vibestack/gen/vibe.ts` | `gen/<name>.effect.vibe`, read off the generated TypeScript |
| `vibestack/gen/react.ts` | `gen/<name>.react.ts` (`useMachine`), in a package that depends on React |
| `vibestack/scan.ts` | how a spec's lines are read; imports nothing, so Studio's page uses it too |
| `vibestack/studio/` | Studio, a workspace package with its own spec, checked by `pnpm --filter vibestack-studio check`: change `spec/`, then its shell in `src/`. Under `pnpm dev`, its `dev` script waits for what its build does, Studio's `gen` and the packages it builds on, then rebuilds the page it serves on each save of the page's sources, and builds afresh when the Vite config, `vibestack/design` or the tokens change: reload the browser, no restart |
| `vibestack/prove.ts` | proves one unit: checks and splices the proof file, runs LemmaScript and `dafny audit`, verifies again with every assertion isolated each definition that fails, and alone every postcondition a failing one could hide |
| `vibestack/proof/lib.dfy` | the library proof files call |
| `vibestack/std/` | specs that ship with the tools, which any spec may import, each with its proof file |
| `vibestack/conform.ts` | the `traces` stage and `spec conformance`: drivers, each in a Node of its own, `driver:` programs and recorded traces; saved counterexamples; the driver stub |
| `vibestack/explore.ts` | the `explore` stage and `spec explore`: serves a package's page with its app script, runs Bombadil on it, and replays and removes a saved run |
| `vibestack/conformance.ts` | the comparing: journeys, deterministic model-based path planning (`planModel`), malformed-input probes, walks, receipts against the events the spec accepted (`receiptProblem`), shrinking and replay; copied into `gen/` for a driver's types |
| `vibestack/testing/` | what packages import: `project()` (the Vitest configuration), the property-test generator, `effectDriver`, `planModel`, `runModel` |
| `vibestack/stories/`, `vibestack/design/` | generated stories and their tests; design tokens and their lint rules. The design project module in [`vibestack/design/project.ts`](vibestack/design/project.ts) builds or checks several token directories in one process. |
| `vibestack/eslint.ts` | `withWorkspaceBarrels` and `vibestackConfig`: ESLint rules enforcing barrel-only workspace `exports` and imports, with stale-ratchet enforcement |
| `vibestack/gen.ts` | the translator: reads what a module imports and defines |
| `vibestack/gen/types.ts` | everything decided by a type |
| `vibestack/gen/print.ts` | expressions |
| `vibestack/gen/classify.ts` | which definition is a transition, a guard or a rule |
| `vibestack/gen/admits.ts` | who each transition's guard can admit, read off its conditions on the sender; the subsets a predicate on a sum names, and the checks a predicate `valid…` names |
| `vibestack/gen/kinds.ts`, `vibestack/kinds.ts` | kinds and instances: what a kind declares, the Quint that asks its rules of a spec's instances beside `reflected`, and running it (SPEC.md, "Kinds and instances") |
| `vibestack/gen/secrecy.ts` | where a secret may go, and where `gen/<name>.ts`, in which a secret is a brand, reveals or conceals one |
| `vibestack/gen/typescript.ts`, `vibestack/gen/harness.ts` | `gen/<name>.ts`, and the Quint module `gen/<name>.run.qnt` that simulation runs |
| `vibestack/selftest.ts`, `vibestack/fixtures/` | the tool selftest and the specs it uses besides the order example |
| `vibestack/selftests/` | the docs, emulate/QA, and standalone example selftests, and helpers used by the selftests |

Node runs all of it directly; `pnpm build` compiles it for the packaged `spec` command.

`check(root)` returns `{ ok, results, next, wrote }`, and `spec check --json` prints each result as one line of JSON as
soon as it is reported, then that object as its last line. Each result has `ok`, `stage` (a stage, or `skipped`),
`summary`, `detail` and, when it concerns them, `where` and `rules` (each rule as `{ file, key }`); `next` is the line
the command line ends with; `wrote` holds the files the check wrote itself, a driver it began or a counterexample it
saved, each with its text, by its path from the root in the JSON, so that `spec watch` takes only a later edit of one
for a change to check again. `pnpm selftest` builds scratch projects from this project's spec or from
`vibestack/fixtures/`, breaks one thing at a time and asserts which stage catches each. It runs as five cached tasks,
each keyed by what its tests
read: `selftest:docs` the documents against every file they can name, `selftest:examples` each standalone example
against its own files and the tools. `selftest:tools:a` and `selftest:tools:b` build scratch projects from the order
example and fixtures. `selftest:tools:rest` also rebuilds the packaged CLI from the workspace, so app manifest changes and changes under
`packages/` or `spec/` invalidate its isolated CI run. The first two each run one shard of the kinds of mistake, the
`describe` named `in shard a` or `in shard b` in `vibestack/selftest.ts`. The third runs the remaining tool tests there.
Changes to either docs or standalone example test code keep the tool shards cached. Keep the longest tests spread over the three.
Changes to the root README rerun the docs and packaged tool checks.
The two suites of the tools, the command line and each kind of mistake, run side by side under one parent, each at most four tests at a time. The order project the
edits copy and a few long checks of fixtures are shared projects: each starts with the tool runs (`action-*` entries)
earlier selftests kept in `.cache/selftest/.spec-cache` and leaves its own there; entries unused for a week are pruned.
A test that observes a tool really running uses a scratch project of its own, which starts empty.
Scratch dependency installs clone package files when the filesystem supports it and copy them otherwise. Both methods leave the shared store's hardlink metadata stable while parallel checks observe an installed verifier.
`pnpm selftest` runs all five through Turborepo, side by side, when framework validation is requested; this application's `pnpm verify` checks its own packages. Each of the three
`selftest:tools` processes bounds its own tests and tools to the machine and checks the order project once for itself,
so three at once ask about three times what one does: on a machine too small for that,
`pnpm selftest --concurrency=1` runs one at a time, to the same cached results. What a change to the
tools owes it, and the sync skill, is in [AGENTS.md, "Definition of done"](AGENTS.md#definition-of-done).

For phase timings, subscribe to the Node diagnostics channel `vibestack:check:phase` before running `spec check`.
Each message has `root`, `checkStartedAt` (Unix milliseconds), `phase`, `event` (`start` or `end`) and
`elapsedMs` (milliseconds measured by a monotonic clock since the check acquired its project lock). Phases
can overlap. The simulation end records when the last simulation settled. Its message can arrive later,
once generation has scheduled every simulation. An ordinary exception closes open phases as the check
unwinds. If the process is interrupted, only events already delivered are available. The check's results
and exit code still come from its normal output. Keep subscribers' output outside the project and catch
errors in subscribers, since Node reports a thrown subscriber error as an uncaught exception.

## Architecture

The spec owns the rules and state; generated code is its runtime contract.
Pure logic Quint cannot express lives in `src/**/*.ts` with proved `//@`
contracts. VibeLang owns effects and I/O; React reads the generated `Machine`
service through hooks. Persisted data enters through `decodeState` or a
schema, never by trusting stored JSON. Controls follow `enabled`, and the
shell applies events through `Machine` or the generated Effect adapter.

### Sources and generated files

Every root spec module is generated into the root's `gen/`. Modules owned by
`apps/<name>` or `packages/<name>`, and the modules they import, are also
written into that owner's `gen/`; packages import their own generated files.
See [SPEC.md, "One spec tree"](SPEC.md#one-spec-tree).

| Source | Output | Written by; kept in Git |
|---|---|---|
| `spec/**/*.md` | TypeScript core, Quint harness and Dafny under `gen/` | `spec gen`, `spec check`; no |
| Generated TypeScript | `gen/<name>.effect.vibe`; `gen/<name>.react.ts` (`useMachine`) in a package that depends on React; driver types in `gen/<name>.conformance.ts` over `gen/_conformance.ts`; the machine runtime `gen/_machine.ts` | `spec gen`; no |
| A shell importing `apply`, with no driver | `test/drivers/<name>.ts`, a stub to fill in | `spec check`; yes, once filled in |
| `src/**/*.schema.{ts,vibe}`, `src/**/*.contract.{ts,vibe}`, the `Schemas` of each `gen/*.effect.vibe` of the package's own areas | `.cache/generated/tests/` | `vibestack/testing/generate.ts`, before each package test run on `project()`; no |
| Component props and `*.meta.tsx` | Stories, catalog and interaction/accessibility tests in `generated/stories/` | `vibestack/stories`; no |
| `packages/design-system/tokens.json` | Theme CSS in `packages/design-system/generated/` | `vibestack/design`; no |
| `vibestack/` | Packaged `spec` command in `dist/` | `pnpm build`; no, included in the package |
| The review | `spec/lock.json` | `spec check` once every other stage passes, or `pnpm accept` with `"signOff": true`; yes |
| A journey or walk that disagrees with the application | `test/counterexamples/<name>/` | `traces`; yes, replayed before later walks |
| An exploration that broke a property | Bombadil's run of the page in `test/__traces__/bombadil/` | `explore` (`vibestack/explore.ts`); no, replayed first and removed once it breaks nothing |

The adapter and driver types read the generated model; `traces` uses events
found by the simulator; property tests read schemas and contracts. Generated
outputs are never edited by hand. A driver reaches the real application and
imports `gen/` only as types, so it does not compare the model with itself.

### Caching

Core generation produces deterministic code. It, and the story and property-test
generators, write files only when their bytes change and remove outputs whose
sources have gone: a check that changes no spec leaves `gen/` and the owners'
`gen/` untouched, so nothing that watches them rebuilds. Whole-tree `spec gen`
keeps the generated files in memory until every model is valid, then updates
changed files. An invalid edit leaves the existing outputs in use. A check loads
each generated module from its own `.spec-cache/run-<number>/`, removed when it ends. The first check in a new
process uses the same path so Node can reuse compiled modules. `.spec-cache/`
remembers each run of Quint (which parses and typechecks a harness once for all its simulations, each run by Quint's
evaluator on the result: `vibestack/simulator.ts`), and of LemmaScript and Dafny on a proof, under the program as installed, its arguments and
the files it reads, without their prose, comments and layout (`vibestack/action.ts`),
and each simulation and proof result under a fingerprint of a spec and its
imports, the versions of the programs beneath (Quint and Node for a
simulation; Node, LemmaScript, Dafny and Z3 for a proof, whose key holds the
whole unit) and the code of only the tools that stage runs: `simulate.ts`,
`units.ts` and what they import, or `prove.ts` and what it imports, each read
as its tokens and line breaks, so that rewording a comment in a tool runs
nothing again. A
simulation cites each rule at the line it is on now, so prose that only moves
the rules simulates nothing again. The programs and their versions are read
for each key, so a process that outlives a reinstall, as `watch` does, runs and
remembers under the programs installed now. Each tool runs in a process group
of its own, and a check that is interrupted, or that exits, ends each group
still running and the group of each process a tool started outside its own, as
a browser is: no verifier, simulation or browser outlives it. A worker of the
simulator also ends when the process that started it is killed, once the job it
is in ends; one that ends in a job leaves that job unremembered and is replaced
for the next. Once the jobs stop coming, as while a check's later stages run,
the two workers used last wait for the next and any other ends after ten
seconds. None outlives the process of its check: `watch` and Studio run each
round's check in a process of its own, so each round starts its workers again,
at some 0.3 s of CPU each. A tool stopped
for its time or its output is ended the same way. An unreached simulation goal
or an event its guard never allows cancels the queued proofs started alongside
the simulations. On systems with process groups, it also stops their running
tools. The check reports every simulation and waits for the tools to close
before it releases the project lock. A run
of a tool is remembered when it reached its answer, a refusal of its input
included, never when it was stopped, timed out or failed for want of a file or
program: an unchanged unit whose proof failed runs neither again, and an edit
to a proof file only checks and verifies the Dafny it changes. Shared proof
imports are rendered once per name prefix and citation setting. A unit offered
what the units it imports proved is proved once when their results are
remembered, and meanwhile, to be proved again if they fail, only while one of
them is still being proved. A test run
may run any tool, as Studio's do, so it is keyed by all of them, and with a
typecheck, a driver's run and an exploration by VibeLang's version and bytes.
An exploration is keyed by the code that explores and what its page reads
(`pageInputs` in `vibestack/explore.ts`), which holds every tool when the
page runs one, as Studio's does.
Vitest stores transformed test modules per package. That package's installed
lockfile controls when its transforms are cleared.

A tool integration checking disposable projects can import `check` and
`withFormalCache` from [vibestack/formal](vibestack/formal.ts) to reuse
completed Quint, LemmaScript and Dafny actions in one Node process. Use a directory writable only by trusted
runs. Each project keeps its own lock, generated files and stage results.
A nightly or acceptance check still reads fresh inputs.
It also remembers a package's passing test run under a hash of what its tests
read; a driver's passing run under the same hash and the events the simulator
found; and a passing typecheck under the package's files without its Markdown,
Quint and Dafny, its `tsconfig.json` chain and included files, and each file outside
`node_modules` that the compiler listed as read. `watch` checks again when any
file of the root or an owner changes, is added or is removed, outside `gen/`
and the directories no stage reads (`node_modules`, build output, saved
explorations, hidden directories), since a missed change would leave a stale
pass on screen; it does not check again for a file the last check wrote
itself, such as a driver to fill in or a saved counterexample, while the file
still holds what it wrote. `spec.ts` turns on Node's compile cache before it
loads the pipeline, and hands its directory to every process a check starts,
so each `spec` process, Studio's checks, Turborepo's tasks and the tests and
drivers they run included, compiles only the code that changed.

To precompute normal-profile simulations for a subset of a disposable project,
use `precomputeSimulations(projectDirectory, readSpecs(projectDirectory), moduleNames)`
from the same entry point inside `withFormalCache`. It compiles the selected
modules and their transitive imports, runs the selected simulations and replay,
and returns their verdicts in the requested module order. Treat a failed verdict
or rejection as a failed precomputation. Run the full check with the shared
actions to verify the whole project.

For a transfer between trusted runners, call `prepareSimulationReceipts` with
the same three arguments and an existing private scratch directory as the
fourth. It returns `results` and, when all requested simulations passed and
their receipts are complete, `seedDirectory`. Otherwise `partialDirectory`
can hold the certified model typechecks and simulation results available from
the run, including reproducible failures. Transfer only the files in the
returned directory. Copy them into the receiving project's `.spec-cache`
before the full normal check and keep them within the same trust boundary as
other spec cache entries. The check computes its own keys and recomputes a
missing or unreadable result.

Turborepo caches `gen`, `build`, `typecheck`, tests, selftest and lint according
to `turbo.json`. The task entry point fingerprints Node, VibeLang, Dafny, Z3
and their runtime files before Turbo hashes its inputs. Missing proof tools
have their own task cache identity, and the proof stage requires the verifier
and solver. What it reads of an installed file, and Dafny's version, is remembered across processes in
`$XDG_CACHE_HOME/vibestack` (`~/.cache/vibestack` by default) while the file's
device, inode, size and modification and change times stay the same, so an
unchanged toolchain is not read again, nor Z3 asked its version. A check
reads those times of Dafny's installation once, and reads them again after each
run of Dafny, so a result is not remembered when the verifier was installed
again during the run.

The tooling package sets `--skip-gen-on-pack` in its prepare script. A
`pnpm pack` still builds the CLI and Studio. It skips the application's
generated models, which the tools' tarball does not contain.

On GitHub Actions, the nightly check builds the tools
during install and generates the application in its nightly task graph. Other
jobs use the same strict generation task as verification, so a successful
install warms the task cache. Local-only verification jobs save the successful
generation archive before the long suite starts. Studio's shared Slop UI can
trigger that generation during the workspace build. Generated stories,
browser build artifacts, compiler declarations and successful test receipts
are restored with their owning task. `check` is never skipped whole: its
`driver:` programs run the real application in `traces` every time. Standalone examples install and check
separately, outside the workspace cache.

A complete passing Vitest run records its input fingerprint. `check` reuses
that result only while its source, generated core, transitive workspace
inputs, lockfile and fixed profile match. The fingerprint covers the package's
files, with the packages nested under its `test/` as fixtures but not other
nested packages, and of each `workspace:` dependency what a dependent can
load: not its `spec/`, Markdown outside `fixtures/`, tests, drivers, traces,
counterexamples or nested packages, nor its `gen/` unless its code or manifest reaches into it; a
file a test reads from elsewhere comes through a declared dependency, as the
root's `@repo/design-system` does. A typecheck is keyed by the scripts and
JSON alone, and then by the content of every file the compile read. Neither
covers the simulations' traces in `gen/traces/`, which no test reads and a
check rewrites, nor the prose `spec init` and the tools keep at a package's
top (`README.md`, `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `SPEC.md`). Turbo's
`//#test` inputs cover the same files but the root's Markdown, so a restored
receipt matches unless another root document changed, and then `check` runs the
root's tests itself. Generated code names each rule by its heading, not its line, so
prose that only moves a rule changes none of these keys. Filtered, exclusive, interrupted
and failed runs record no complete result. Acceptance and nightly checks
bypass these receipts and the inner verification cache. The nightly setup
restores the versioned Quint evaluator without restoring verification results.
An owner with a
direct or transitive `link:` dependency runs its inner tests, typecheck and
drivers afresh because the linked files can change independently of the
lockfile.

The spec cache retains recent branch and profile results for 30 days within
256 MiB, evicting the oldest unused results first. A check's own entries are
preserved. Proof identity covers the verifier and solver contents, so moving
an identical installation does not invalidate it and replacing an executable
with the same version does; tests, drivers and explorations are keyed by the
verifier too, since they may run proofs, as Studio's do. A process that
outlives a reinstall, as `spec watch` does, reads the installed toolchain
again on the next check. Simulations and proofs include the resolved package files
and dependency links for Quint and LemmaScript. Each check shares an installation
inventory across runs of the same tool and validates its files before publishing a batch.
Recognized stock pnpm POSIX tools run in private copies of their declared package
closure with the selected Node interpreter and no ambient module search. The
simulator uses the tool-local Quint copy, which may differ from the CLI version.
Source and private files are checked before publication. Custom launchers, Windows
shims and Node preload options retain ordinary execution without receipt reuse.
The first action, long actions, completed stages and the end of the check flush pending results.
If a concurrent installation changes these files, the check discards the pending results
and retries under the same project lock. It stops after two unsuccessful retries. A
simulation also depends on the bytes of Quint's installed Rust evaluator. A
run that installs its evaluator can produce a result; the next run records it
against the installed binary. The task runner supplies the evaluator fingerprint
to simulation-capable tests and selftests, leaving generation, builds and
typechecks reusable before and after installation. Turbo passes `QUINT_HOME`
to tasks so they use the selected evaluator. Its bytes determine the fingerprint.
In CI, the default branch's `verify` job saves only the Turborepo entries its
own run hit or wrote, which the run summary names.

The shared Dafny library is a direct input of the tool package build and the
Studio tests that run proofs. An edit to that library leaves application build
keys unchanged.

### Seeds and budgets

`vibestack/testing/profile.ts` is the one source of the fixed profiles:

| Invocation | Values per property and maximum driver walks | Seed | Seconds exploring each page |
|---|---:|---:|---:|
| normal local checks and every pull request or push | 1,000 | 1 | 60 |
| `pnpm all check -- --nightly` | 20,000 | 2 | 300 |

A driver's `options.walks` can impose a smaller maximum for an expensive
journey. Quint mixes the selected profile's seed into its model-derived
seeds. The nightly command always performs fresh verification; it does not
reuse an earlier nightly pass. `FUZZ_RUNS` and `FUZZ_SEED` do not configure
these checks. A failing property prints its fixed-profile replay command;
a driver's shrunk counterexample is saved and replayed on every later run
([SPEC.md, "Conformance"](SPEC.md#conformance)).

Exploring a page is bounded by time, Chrome's start included, not by a
count, and Bombadil takes no seed: two runs try different actions. What a
failing exploration found is saved and replayed instead
([SPEC.md, "Exploring the page"](SPEC.md#exploring-the-page)).

### Which test, for what

[AGENTS.md, "Tests"](AGENTS.md#tests) defines what earns a test and the rules
`check` enforces. The hello world in `apps/app` demonstrates each kind.

| Kind | Checks | Source or example |
|---|---|---|
| Formal | Rules and laws for every state and input | `spec/app/`; `.proof.dfy` where Dafny needs help, such as `spec/app/echo.proof.dfy` and `src/greeting.proof.dfy` |
| Model-based | Real shell or UI against the spec: journeys, deterministic transition-covering paths (accepted and refused), malformed input, walks and saved counterexamples | `test/drivers/app.ts` and the recorded `test/traces/app.jsonl`, run by `traces`; `planModel` and `runModel` from `vibestack/testing` in Vitest Node and browser tests |
| Journey/integration | A story through real services, including what a driver cannot see | `@effect/vitest` in `test/app.test.vibe`: reload from storage |
| Component/browser | Story interactions and accessibility; browser-only behavior such as focus and storage | Component metadata `play`; `test/app.browser.test.tsx` in Chromium |
| Exploratory/browser | The served page under random clicks, typing, scrolling and reloads: no uncaught error, console error or failed request, and the properties each rule gives the page, in every state reached | `test/bombadil.ts`, or nothing for Bombadil's defaults; `apps/app/test/bombadil.ts`, run by `explore` |
| Property | What a schema or declared contract promises for generated values | Generated from `src/link.contract.ts` and other `*.schema.*` or `*.contract.*` files |

A generated test asserts its schema or contract, never a recorded result of
its implementation. A schema without a derivable generator is reported; a
module yielding no tests fails its package's test run with the reason.
Effect's `Arbitrary` produces valid values: a driver's `receive` checks
malformed events, and journeys cover other invalid inputs that matter.
Disabled/loading stories test refusal of clicks and keys. Tests do not
compare screenshots.

### What a green check means

| Result | Establishes | Does not establish |
|---|---|---|
| Proved | Dafny proved the obligation for every state and input | Code outside the spec and `//@` files |
| Simulated only | No sampled trace broke an obligation accepted with `pnpm accept unproved` | A proof |
| Model checked within bounds | No violation in the traces and depth checked | Behavior beyond those bounds |
| Runtime tested | The journeys, properties, conformance walks and explorations that ran passed | Untested inputs |
| Not verified | Effects, timing or third parties outside test coverage | An assurance about those behaviors |

Asynchronous Effect programs are tested, not proved. Each `proof` line says
how many obligations are proved and how many are simulated only.

ESLint enforces package exports and the stack boundaries. Knip finds unused
files, exports and dependencies, reading `.vibe` and `.vibex` through VibeLang's
compiler. Madge checks cycles in `.ts` and `.tsx` imports. jscpd fails on any
duplicated block of code outside the examples and test fixtures. Their
configured scopes are in `knip.config.js`, `.madgerc`, `.jscpd.json` and
`eslint.config.js`.

### CI

| When | Runs |
|---|---|
| Pull requests to `develop`, `staging` and `main`, and merge-queue runs | One job: `pnpm cli pr-gate`, which compares the merge with its base (the target branch tip, or the merge queue's base) and fails on uncited or generated-only tests, citations that name no story or rule, drivers that import gen/ and stories or rules left unformalized that the change adds, then every package's build and types with ESLint, Stylelint and the formal inventory (`@repo/contracts` is left to the contracts workflow), without tests, Quint, Dafny or browsers; `ci passed` needs only it. A pull request that changes `cycles/` also runs the trusted unsafe-destination gate |
| Pushes to `develop` | The pull request job, which also saves the spec cache, the generation memo, the pnpm store and Turborepo's cache that pull requests restore |
| Pushes to `staging` and manual runs: one run per branch at a time, and of the pushes that arrive meanwhile only the newest waits to run next | Everything: the package tests; each package's browser tests (the frontend's four slowest files each in a job of its own, and one job for the rest); types, ESLint, Stylelint, Knip, Madge, jscpd and the formal inventory; the offline `workerd` deploy tests; and every check, as `pnpm all check --only`, in a job that builds beside the tests, waits for them, and stops if one failed rather than run its tests again. A merge that breaks one of these shows in the next staging push, nightly run or manual run that includes it |
| Native contract checks | Forge formatting and size checks on pull requests and pushes; the reproducible Solana artifact build and runtime checks on pushes and weekly, and the Windows installer journey on pushes to `staging` and `main`; the check's tests stage runs the Foundry tests, SMT checks and locked Cargo tests |
| Nightly on the default branch | `pnpm all check --continue -- --nightly` runs every check fresh under the fixed nightly profile |

Each row's budget is in [Seeds and budgets](#seeds-and-budgets). A package's tests or browser tests run only when
`pnpm cli test-fingerprint <package>`, the fingerprint of what they read (`vibestack/util.ts`, `testInputs`), has no
passing run in the GitHub cache. Of a workspace package it depends on, the fingerprint covers what that package's
`exports` reach: its top-level files and the directories the exports point into, so a change to the root's `formal/`,
`migrations/` or `reference/` reruns no package's tests or drivers. It also covers the paths a package's `package.json`
lists in `testReads`: what its tests read beyond that, such as a package they bundle, a contract they compile, Markdown,
`spec/` or `.github/`; a test that starts reading such a path adds it there, and the check's own memo reruns it too. A run that passes saves the receipt Vitest wrote, or for browser tests a marker, under
that fingerprint, and hands the receipts to the check, which reuses a receipt whose fingerprint matches as a pass and
runs any other package's tests itself. The `ci passed` job fails unless every other job passed. CI continues checks whose prerequisites pass. A failing
run keeps `test/counterexamples/` and `test/__traces__/`, where a broken
exploration is, as an artifact.

Workspace verification installs Dafny from its pinned release, checked against its SHA-256,
and restores pnpm's store, Quint's evaluator, and what the job adds to: a `selftest-*` job the selftest's shared
tool runs, any other the spec cache of the root, each workspace package and each example; the `tests`, `browser`, `lint` and `test-deploy` jobs read the `verify` job's, whose `~/.quint` evaluator keeps their install-time generation from taking minutes. The key is of the job, the
lockfile and the commit. A job tries both key layouts for its own name and current lockfile, then tries the current
layout for another lockfile. Selftest jobs on pull requests first try an archive for that pull request and lockfile.
The `develop` push's `lint` job saves the spec cache when it ends, often many merges behind the branch a job checks out, so
it also generates once over the newest spec cache and saves, as `spec-gen-*`, only the
entries that generation added or read from the previous overlay. Every other job restores that overlay into
`.git/vibestack-spec-cache`, which generation reads on a miss, so a job pays only for its own spec changes.
A successful replay of the entire fixture task can reuse that archive when setup leaves the cached evaluator intact.
Each entry is named by the tools and inputs that produced it, so a job reads only the entries that still apply.
Nightly jobs restore the pinned Quint evaluator and run with fresh verification
results.
The default branch's `lint` job publishes the pnpm store after the frozen
install. Verification jobs can restore it by the same lockfile key; publication
jobs restore no cache. This store holds public packages only because fork pull
requests can read it.
Turborepo shares task results through a remote cache only where `TURBO_TOKEN` is set; otherwise through the GitHub cache.
The task entry point disables Turbo telemetry. Each `selftest:tools` task waits for the root and
Studio test tasks so those integration journeys do not compete with it.
Canonical hosted verification installs the headless shell for Playwright.
In that job, Bombadil installs full Chromium on its first exploration or saved
replay. The nightly check and other setup paths that need both browsers install them during
setup.
Pull requests read shared results; only branch pushes receive the publishing
credential, protected by the `turbo-cache-publish` environment's branch
policy. Only a push to the default branch saves Turborepo's GitHub-local cache, which every branch and pull request
can read. The default branch and each pull request save the spec cache, which a pull request's next push reads
first; other branches save only their small test receipts, so the repository stays under GitHub's 10 GB cache limit. Newer commits replace an older run of the same pull request.
Trusted publication jobs skip dependency and task-cache restoration.
The standalone native contract job checks formatting and bytecode sizes
with its native toolchain. Its setup omits application dependencies, browser
tools and the formal model toolchain. Turborepo's native contract build and
test tasks use contract inputs; the TypeScript contract harness still
depends on generated models. Settlement and fee bundles keep their workspace
build dependencies without compiling the native contracts. Their tests
still build the native artifacts and track the contracts workspace inputs.
Every CI job restores the Turborepo results a job of its name saved, else those of the default branch's `verify` job, on pushes as on pull requests. The `verify` and `lint` jobs save their own on default-branch pushes, since the generation config Vibestack gives only the `verify` job makes its task hashes differ from every other job's. Each push runs on its own rather than waiting for the previous push's run, so every merge gets its own verdict.
Pushes to one branch run one at a time. A run that has started finishes and
shares its completed tasks through the cache, and the newest pushed commit
replaces any run still waiting. Re-run a specific commit when you need the
results for that revision; a re-run starts at once.
Local `pnpm` task commands read the operator's cache credential from
`~/.config/vibestack/turbo-cache.json`, outside the repository. Credentials
are never part of a task fingerprint.

The standalone examples are the tools' own subjects: `pnpm selftest` installs
each from its own lock file and runs its `check`, its page explored where it
has one. An application built on the tools never checks them: its `check`
reaches only its own packages, and the packed toolchain carries no example.
