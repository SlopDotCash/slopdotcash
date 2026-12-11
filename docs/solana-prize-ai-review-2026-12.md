# slop-prize: AI-assisted security review, December 2026

This is a record of an AI-assisted review of the Solana prize program. It is
not an independent audit, and no independent audit of this program exists.

## Scope

- Program: `packages/contracts/solana/programs/slop-prize/src/*.rs`
  (`lib.rs`, `state.rs`, `errors.rs`, `events.rs`, `merkle.rs`, `attest.rs`,
  `token_policy.rs`, `math.rs`).
- Commit reviewed: b6393dea2 on branch `drew/solana-prize`. The next commit,
  abb61ef0d, changed only the deployment runbook, so the program source was
  the same for both reviews.
- Compared against `packages/contracts/evm/src/PrizeVault.sol`,
  `spec/contracts/solanaPrize.md` and the plan's design.
- Date: 10 December 2026. Both reviews were read-only.

## Reviewers

Two separate AI reviews, each with its own angle:

- **Review A, accounts and authorization:** signer and owner checks, PDA seeds
  and bumps, account substitution, the token program and Token-2022 policy,
  optional accounts, account creation and closing, the Ed25519 attestation
  check, key rotation and freeze, and what each actor can do.
- **Review B, money, state machine and time:** the balance of every
  instruction against the vault, double release and double payment, the
  Merkle construction (modelled independently for every list size from 1 to
  500), the lock, the review and backstop timings, and liveness.

## Counts by severity

| Severity | Review A | Review B |
|---|---|---|
| Critical | 0 | 0 |
| High | 0 | 0 |
| Medium | 0 | 2 |
| Low | 3 | 5 |
| Info | 6 | 6 |

Neither review found a path where the vault holds less than the prize owes,
where an amount is paid or released twice, or where a caller can pass another
prize's accounts.

## Medium and Low findings and what was done

Fixed in commit 96935df08 (with tests that failed before the change):

- **No 6-decimal check on an allowed mint** (A L-1, B I-1). `set_allowed_mint`
  now refuses to allow a mint without 6 decimals (`WrongDecimals`).
  Disallowing is unchanged. The deployment planner refuses it too.
- **The owner can keep an actor on an old wallet by cancelling every
  replacement for free** (B M-2, A L-2). Every owner cancel of a pending
  replacement binding now counts toward the three-cancel cap between payments,
  even while the older binding is live; a payment still resets the count, and
  a replacement that is not cancelled becomes payable after the 3-day rebind
  delay. This departs from the EVM vault on purpose.
- **A frozen program lets the owner reclaim every award** (B L-1).
  `reclaim_award` is now refused while frozen. This also departs from the EVM
  vault on purpose.

Accepted, with the reason and the mitigation:

- **A split proposed late can end with nothing awarded** (B M-1, B I-3). A last
  objection near the end of the proposal window leaves no time for a second
  round, and once the backstop passes the owner can withdraw before
  `commit_split` is called. The EVM vault behaves the same way. Mitigation is
  operational: propose as soon as the window ends, commit as soon as the
  72-hour review ends, and alert on a split that is proposed but not committed.
- **Owner cancels are not counted while an identity authority rotation is
  pending** (B L-2). Same as EVM. The registrar keeps rotations short.
- **Tokens sent straight to the vault are never credited** (B L-3). Same as
  EVM. The funding page must use `deposit`.
- **An award's clock is its list's commit time** (B L-4). Intended by the
  spec. The keeper commits every entry right after the list is committed.
- **A Config key rotated onto an existing prize owner** (B L-5). Not checkable
  on chain, since prizes are unbounded. The registrar does not rotate onto a
  sponsor's wallet.
- **The registrar is the single root of trust, and a 2 of 2 registrar that
  loses one key can never rotate, freeze or void again** (A L-3). Same shape
  as EVM. Mitigation: alert on every rotation proposal event. Whether to use a
  2 of 3 registrar with an independently held third key, so one lost key is
  survivable, is an open decision for the owner before deployment.

The Info items (identity authority and split signer trust, USDC's freeze
authority, keypair-only destinations, the shared network domain, program ID
and initialisation order, the 2% fee taking an award below 50 units) are
recorded in the review files and need no change.

## Final whole-branch review and the last fix

After the fixes above, a third AI-assisted review read the whole branch
(program, tests, planner, spec and runbook) on 10 December 2026. It found no
Critical issue and two Important ones, both about the freeze:

- **The two releases were not stopped by a freeze** (I-1). `reclaim_award`
  was refused while frozen, but `release_uncommitted_split` and
  `release_uncommitted_picks` were not, so during a freeze the owner could
  still take back the part of a committed list whose awards had not been
  committed yet.
- **A registrar that can never unfreeze held unpaid awards for good** (I-2).
  With a 2 of 2 registrar, one lost key while frozen meant no payment and no
  reclaim, ever, in a program nobody can change.

Fixed in commit aecbbb9ba (with tests that failed before the change):

- Both releases now take the Config account and are refused while frozen
  (`Frozen`), as `reclaim_award` is.
- A reclaim or a release is allowed even while frozen once 730 days
  (`FROZEN_LONG_STOP`, twice the 365-day period) have passed since the commit
  time it already measures from: the award's for a reclaim, the split's or
  the batch's for a release. Before that, and in every other respect, each
  instruction is unchanged. No error code, account layout or seed changed.

What this costs, accepted by the operator: if the program stays frozen for
730 days, sponsors can take back unpaid awards, and the contributors behind
them are never paid by the program. Until then the money cannot move.

Still open for the owner before deployment: 2 of 2 or 2 of 3 for the
registrar. The runbook states the risk of 2 of 2 in step 1. The six minor
points of the final review were wording in the runbook and are corrected
there.

These last bytes were tested by the LiteSVM suites on the `--arch v2` build.
They have not been run on devnet; the devnet runs used the bytes before this
fix. The `solana-prize` CI job runs the validator suite on the `--arch v3`
build.

## Not reviewed

- Off-chain services: the attester and split signer Workers, the keeper,
  settlement scoring and the site.
- Deployment keys and how they are held.
- The Squads multisig program and the registrar's Squads configuration.

## How the fixes were tested

The LiteSVM suites (`scripts/test-prize-unit.sh`) run against a `--arch v2`
build of the same source, because the time-based tests need a build LiteSVM
loads. The deployable `--arch v3` build is covered by the validator suite
(`scripts/test-prize.sh`) in CI and by the devnet rehearsal.
