# Prize split signer

A prize vault (see the [prize vault contract](../contracts/evmPrize.md)) takes
a split or a batch of sponsor picks only with an attestation from the
factory's live split signer. The split signer is its own Worker per network,
with its own key (`SPLIT_SIGNER_PRIVATE_KEY`) and its own journal
(`prize-split-signer-v1`). It sends no transaction and answers no HTTP
request. Later work writes award lists into `prize_award_lists` with status
`ready`; the signer is the only writer of `signed` and `refused`. A list that
cannot be signed yet stays `ready` for a later run; a refusal is final. Each
vault's lists are read on their own, at most 20 a run, so a vault that fails
verification holds up no other vault. Each list is
one round of a split pot or one batch of a picks pot, numbered by its
`sequence`. Source digests are compared and signed in lowercase.

## Story: Sign a ready prize award list once

> As a sponsor or a contributor, I want an award list signed only when the
> vault can take it, so a signature never commits money the contract or the
> rules would refuse.

### Only the live split signer signs, and never with the identity authority's key

Each run verifies the vault as a reviewed prize pin at the finalized block
and reads the factory's split signer and identity authority there. A key that
is the live identity authority stops the run for that vault and leaves its
lists `ready`, also while the factory is frozen. A key that is not the live
split signer refuses every list of the vault with `signer_not_split_signer`.

```quint
type SignerCheck = SignerOk | SignerIsIdentity | SignerNotSplitSigner
pure def signerCheck(key: str, splitSigner: str, identityAuthority: str): SignerCheck =
  if (key == identityAuthority) SignerIsIdentity
  else if (key != splitSigner) SignerNotSplitSigner
  else SignerOk
```

### A frozen factory leaves every list ready

While the factory is frozen nothing is signed or refused for its vaults; the
lists wait for a later run.

```quint
pure def mayDecide(frozen: bool): bool = not(frozen)
```

### A list is signed only after the window ends, for the next round or batch, while the contract can still take it

A list whose kind is not the vault's rule is refused `wrong_kind`. Before the
finalized block reaches the window end the list waits. A split list for a
round already reached is refused `wrong_round`; one for a later round than
the next waits. While the current proposal is in its 72-hour review and
neither objected nor voided the next round waits; past its review unobjected
it is refused `split_pending`, and a partly or fully committed split refuses
it with `split_committed`. Its own review of 72 hours plus a margin of 24
hours must end before the backstop at window end plus 90 days
(`too_close_to_backstop`). A picks list for a batch already committed is
refused `wrong_batch`; one for a later batch than the next waits. It must
come before the payout deadline (`past_deadline`), with a reason of 20 to 500
characters on every entry (`reason_missing`) and at most 50 entries
(`too_many`).

```quint
type Timing = TimingOk | Wait | WrongRound | SplitPending | SplitCommitted | TooCloseToBackstop | WrongBatch | PastDeadline
pure val splitReview: int = 259200
pure val splitMargin: int = 86400
pure val backstop: int = 7776000
pure def splitTiming(finalizedTime: int, now: int, windowEnd: int, sequence: int, round: int, proposedAt: int, open: bool, committed: bool): Timing =
  if (finalizedTime < windowEnd) Wait
  else if (sequence <= round) WrongRound
  else if (sequence > round + 1) Wait
  else if (round != 0 and committed) SplitCommitted
  else if (round != 0 and open and now < proposedAt + splitReview) Wait
  else if (round != 0 and open) SplitPending
  else if (now + splitReview + splitMargin >= windowEnd + backstop) TooCloseToBackstop
  else TimingOk
pure def picksTiming(finalizedTime: int, now: int, windowEnd: int, payoutDeadline: int, sequence: int, batches: int): Timing =
  if (finalizedTime < windowEnd) Wait
  else if (sequence <= batches) WrongBatch
  else if (sequence > batches + 1) Wait
  else if (now >= payoutDeadline) PastDeadline
  else TimingOk
```

### Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance

Malformed entries, a zero actor or amount, or a list the chunking refuses are
`bad_entries`, as are a total or count that differ from the row. A team
account or an account in the row's excluded list is `excluded_actor`. A source
the vault already used is `source_used`. A total above the vault's live free
balance is `over_balance`.

```quint
type EntryCheck = EntriesOk | BadEntries | ExcludedActor | SourceUsed | OverBalance
pure def entryCheck(wellFormed: bool, excluded: bool, used: bool, total: int, rowTotal: int, freeBalance: int): EntryCheck =
  if (not(wellFormed)) BadEntries
  else if (excluded) ExcludedActor
  else if (used) SourceUsed
  else if (total != rowTotal) BadEntries
  else if (total > freeBalance) OverBalance
  else EntriesOk
```

### A round or batch is signed at most once

The signer journals each signature under its network, vault, kind and
sequence before marking the row `signed`. The same row and digest again reuse
the journaled attestation; any other list for that round or batch is refused
with `already_signed`.

```quint
type Journaled = { rowId: str, digest: str }
pure def signAgain(stored: Journaled, rowId: str, digest: str): bool = stored.rowId == rowId and stored.digest == digest
```

### Anyone reads the latest signed list of a prize vault

`GET /api/v1/prizes/:vault/attestation/:network` answers the kind, sequence,
chunks in signing order (each picks entry with its public reason), total,
count and attestation of the vault's latest `signed` list, and 404 when there
is none.

```quint
pure def answered(signedLists: int): bool = signedLists > 0
```
