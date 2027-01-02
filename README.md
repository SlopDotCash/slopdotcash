# Slop on Vibestack

Turn your open-source project's pull requests into money.
[Slopbot](https://slop.cash/slopbot) asks new contributors to put $5 behind a pull
request. Slop also runs private security reports, prizes and funded projects.

[slop.cash](https://slop.cash) runs from this repository: `main` has been
production since the 29 November 2026 cutover, and `develop` is the default
branch for pull requests. Slop pays open-source contributors from project pools
for work that maintainers merge, runs [prizes](https://slop.cash/prizes) for
work on listed repos, and gives every listed project private security
reporting ([slop.cash/secure-your-repo](https://slop.cash/secure-your-repo)).
Report a vulnerability in Slop itself as described in [SECURITY.md](SECURITY.md).
[Sloperator](https://github.com/SlopDotCash/sloperator) is the desktop and
terminal app that maintains repos and contributes to funded projects using your
own AI subscriptions.

Slop is built with [Vibestack](https://github.com/SlopDotCash/vibestack),
specification first. The product requirements and state machines begin at
[spec/index.md](spec/index.md).
The [migration record](docs/migration.md) explains the source revisions,
domain ownership, acceptance requirements and external evidence boundaries.

## Current phase

This branch implements Slop across the workspace packages (`apps/*` and
`packages/*`) against the specification tree. The
[spec catalog](formal/spec-catalog.json) lists every spec document with its
stories and formal rules. Dafny proofs cover specifications in `spec/`
and implementation code in `apps/` and `packages/`.

The [formal inventory](formal/README.md) maps all 67 PRD subsections and all
473 original models to the active spec tree. The pinned PRD is preserved in
[docs/slop-product-requirements.md](docs/slop-product-requirements.md).
New project automatic-closure consent starts unchecked (13 November 2026
decision), paid trace licensing is retired in favor of Collect traces under
private trace contract v4 from reward month 2026-12 (30 November 2026
decision), and reverted merges lose credit before month freeze (4 December 2026
decision).

The [verification record](formal/verification.md) tracks checked proofs, Quint
replay evidence, and remaining legacy equivalence and external acceptance
gates. See the [review lock](spec/lock.json) for recorded spec reviews
and verified TypeScript contracts.

## Set up

Use Node 26, pnpm 10.24.0 and Dafny 4.11 on PATH.

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm install` also creates any missing project-relative skill links in
`.agents/skills/` and the other agent harness directories; `CLAUDE.md` is a
symlink to `AGENTS.md`.

Read [AGENTS.md](AGENTS.md), [SPEC.md](SPEC.md), and the relevant skills before
editing the spec. The full [Vibestack guide](vibestack/README.md) explains the
framework and its examples. All commands below run from the repository root.

## Commands

| Command | Result |
| --- | --- |
| `pnpm check` | Parse, typecheck, simulate, replay, prove and review the spec tree, then run applicable tests and conformance checks |
| `pnpm gen` | Generate the core and machine adapters from the spec |
| `pnpm dev` | Open Studio and run the Slop workspace dev servers |
| `pnpm studio` | Open Studio for specification editing and review |
| `pnpm verify` | Run the complete template engineering gate, including Knip, Madge and jscpd |
| `pnpm accept` | Record the user's reviewed specification after every required check passes |

The tools own `gen/`, `.spec-cache/`, `.studio/` and `spec/lock.json`.
The user signs off the specification with `pnpm accept` after reviewing its
prose, Quint, proofs and validation results.

## Local website checks

Run `pnpm install` and `pnpm start` in a trusted
[vibestack-emulators](https://github.com/SlopDotCash/vibestack-emulators)
checkout. In a Slop shell, set `VIBESTACK_EMULATORS_DIR` to its absolute path.

```sh
pnpm cli emulate twins x cloudflare --run smoke --json
pnpm cli emulate twins x cloudflare --run smoke --browse --json
pnpm cli emulate twins x cloudflare --run smoke --tasks --json
```

The first command gives browser and API links into the same synthetic run.
Omit the site IDs to list all sites. The second also runs Puppeteer in a
fresh run and checks sign-in, demo verification, search and reset. Set
`CHROME` to the Chrome executable if needed and `VIBESTACK_TWINS_URL` for
a loopback origin other than `http://127.0.0.1:4319`. These checks supply
local simulation evidence only. The API emulator manifest, live captures,
OAuth credentials and provider verification status are separate.

With `--tasks`, give the browser agent a selected site's `data.tasks[].prompt`.
Check `requiresConfirmation` before the final action. A read-only site
returns a research task. Run the command again to check `completed` in the
same run. Adding `--browse` keeps browser QA in its own isolated session.

## Contributing

Open every pull request against `develop`, Slop's default
branch. Follow [CONTRIBUTING.md](CONTRIBUTING.md) and
[AGENTS.md](AGENTS.md), including the
[TypeScript conventions](AGENTS.md#typescript-best-practices).

- Verify that the proposed merge fully implements and integrates the stories
  and models in the [top-level spec](spec/index.md) and its linked specs. Every
  change must match the owning stories, rules and models exactly.
- Show before-and-after results for every code change. For UI changes, attach
  before-and-after screenshots of the affected flow. Remove unused code,
  unnecessary files and temporary artifacts from the diff.
- Run the complete `pnpm verify --continue` suite for every pull request,
  including Quint, Dafny, Bombadil and all other required checks. Record the
  results and verify that every required check passes and all Vibestack
  requirements are met before merging.

## Structure

| Path | Contents |
| --- | --- |
| `spec/` | One product specification tree organized by domain |
| `formal/` | Source provenance, coverage mappings and verification records |
| `reference/slop-main/formal/` | Exact original Quint models and source inventories |
| `docs/` | Migration and pinned product-policy sources |
| `apps/` | Slop deployable applications (`app`, `backend`, `contributor`, `fees`, `operations`, `points`, `security`, `settlement`, `slopbot`) |
| `packages/` | Shared Slop packages (`frontend`, `ui`, `design-system`, `contracts`, `platform`, `ports`, `cli`) |
| `vibestack/` | The framework, Studio, examples and toolchain guide |

Slop's license is retained at [LICENSE](LICENSE). The framework's license is
retained at [vibestack/LICENSE](vibestack/LICENSE).
