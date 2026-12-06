# Formal migration inventory

Start at [the product specification](../spec/index.md) and
[the migration record](../docs/migration.md).

- `source-manifest.json` pins the template, PRD and legacy-model sources.
- `requirements.json` maps every PRD subsection to the active spec tree and
  preserves its complete source text.
- `model-map.json` preserves every legacy model's digest, source entries,
  actions and named scenarios, and maps it to an active domain.
- `spec-catalog.json` inventories the active stories, formal rules and imports.
  `node formal/catalog.ts` writes it from the spec tree; `pnpm formal:check`
  refuses a catalog that differs from what it writes.
- `legacy-reconciliation.json` reconciles every legacy action (but `init` and
  `step`) and named scenario with the successor rule that carries it, the
  reason the successor abstracts it, or the open gap in the spec that should
  own it. `formal/check.ts` checks that each named definition exists.
- `legacy-validation.json` records direct Quint typechecks and seeded named
  scenarios on the retained models. `validation/main-model-delta.json` records
  six later additions and changes, retained under `reference/slop-main-delta/`.
- `verification.md` records this branch's actual validation results and gaps.
- The domain verification JSON records and `validation/` logs retain exact
  source identities, bounded simulations, differential checks and proofs.

The original files under `reference/slop-main/formal/` are immutable migration
evidence. The active Vibestack model is the root `spec/` tree. A legacy model's
mapping does not establish its transition-level equivalence to a new model.
`legacy-reconciliation.json` records the reviewed comparison per transition
and scenario; a rule entry names the carrying definitions, and an entry still
marked as a gap is open work.

Cryptography, external authority, provider judgments, database atomicity,
filesystem locking, chain finality, UI behavior and delivered mail remain
external obligations. Their modeled observations require verified adapters and
real-entry-point conformance; models alone do not substitute for runtime,
provider, browser, database or on-chain acceptance evidence.

The retained baseline has passed direct Quint typechecking for all 473 models.
Its seeded named-test runs completed successfully across those same files.
The commands, exact tool versions and per-file outcomes are in
`legacy-validation.json`. Active-spec outcomes are recorded in the domain
verification files and the full-tree report independently.
