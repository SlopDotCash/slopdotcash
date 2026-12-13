# Prize split signer

A prize vault (see the [prize vault contract](../contracts/evmPrize.md)) takes
a split or a batch of sponsor picks only with an attestation from the
factory's live split signer. The split signer is its own Worker per network,
with its own key (`SPLIT_SIGNER_PRIVATE_KEY`) and its own journal
(`prize-split-signer-v1`). It sends no transaction and answers no HTTP
request. The sponsor's picks route and the split scoring job write award lists
into `prize_award_lists` with status
`ready`; the signer is the only writer of `signed` and `refused`. A list that
cannot be signed yet stays `ready` for a later run; a refusal is final for the
signer, though the list's writer may correct and reopen it. Each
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
is the live identity authority, or the reviewed factory's identity
authority, stops the run for that vault and leaves its
lists `ready`, also while the factory is frozen. A key that is not the live
split signer refuses every list of the vault with `signer_not_split_signer`.
On `solana-mainnet` the key is an Ed25519 seed (`SOLANA_SPLIT_SIGNER_SEED`),
the pin is a reviewed `slop-prize` prize, and the live split signer and
identity authority are read from the program's Config at the finalized slot;
while a split signer rotation is pending in that Config the vault's lists stay
`ready`.

```quint
type SignerCheck = SignerOk | SignerIsIdentity | SignerNotSplitSigner
pure def signerCheck(key: str, splitSigner: str, identityAuthority: str): SignerCheck =
  if (key == identityAuthority) SignerIsIdentity
  else if (key != splitSigner) SignerNotSplitSigner
  else SignerOk
```

### A frozen factory leaves every list ready

While the factory is frozen nothing is signed or refused for its vaults; the
lists wait for a later run. On Solana the program's Config is frozen for every
prize at once, and each run logs `prize_list_frozen` for each vault it skips.

```quint
pure def mayDecide(frozen: bool): bool = not(frozen)
```

### A list is signed only after the window ends, for the next round or batch, while the contract can still take it

A list whose kind is not the vault's rule is refused `wrong_kind`. Before the
finalized block reaches the window end the list waits. A split list for a
round already reached is refused `wrong_round`; one for a later round than
the next waits. While the current proposal is neither objected nor voided and
not committed, in its review or past it, the next round waits, since the
registrar may still void it while the factory is frozen; a partly or fully
committed split refuses it with `split_committed`. Its own review of 72 hours plus a margin of 24
hours must end before the backstop at window end plus 90 days
(`too_close_to_backstop`); that refusal is final and expected, the pot is
missed and waits for its backstop, so it is logged as information and never
as a fault. A picks list for a batch already committed is
refused `wrong_batch`; one for a later batch than the next waits. It must
come before the payout deadline (`past_deadline`), with a reason of 20 to 500
characters on every entry (`reason_missing`) and at most 50 entries
(`too_many`). On Solana the times are the finalized slot's block time, a prize
with no Split account is at round 0, the program keeps one Split account whose
committed flag stands for the whole split, and a picks list whose first source
is not above the prize's last committed pick source is `bad_entries`.

```quint
type Timing = TimingOk | Wait | WrongRound | SplitCommitted | TooCloseToBackstop | WrongBatch | PastDeadline
pure val splitReview: int = 259200
pure val splitMargin: int = 86400
pure val backstop: int = 7776000
pure def splitTiming(finalizedTime: int, now: int, windowEnd: int, sequence: int, round: int, open: bool, committed: bool): Timing =
  if (finalizedTime < windowEnd) Wait
  else if (sequence <= round) WrongRound
  else if (sequence > round + 1) Wait
  else if (round != 0 and committed) SplitCommitted
  else if (round != 0 and open) Wait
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
balance is `over_balance`. On Solana a list holds at most 500 entries, each
gross and the total fit in 64 bits, sources must strictly increase as bytes in
the order stored (the signer never re-sorts them), a source is used when its
Award account exists, owned by the program, and the signer signs the program's
163-byte split or picks message over the list's Merkle root with Ed25519,
checking the signature before it is stored.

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

The signer journals each signature under its network, vault, kind, sequence
and its own address before marking the row `signed` and recording itself as
the row's signer. The same row and digest again reuse the journaled
attestation; any other list for that round or batch is refused with
`already_signed`. On Solana the vault is the prize address, the digest is the
signed message, and the attestation is stored as
`{"signature","root","signer"}` with the 64-byte signature in hex.

```quint
type Journaled = { rowId: str, digest: str }
pure def signAgain(stored: Journaled, rowId: str, digest: str): bool = stored.rowId == rowId and stored.digest == digest
```

### A list signed by a rotated-out split signer is signed again before it reaches the chain

When the registrar rotates the split signer between a signature and its
proposal, the new signer finds the vault's latest `signed` row recorded under
another signer. If its round or batch has not reached the chain, the row goes
back to `ready` with its attestation cleared and is decided again in the same
run, so the new key signs it; a row already on chain is left as it is. The
journal key carries the signer, so the new key is never held by the old
key's entry. Only the live split signer reopens a row.

```quint
pure def reopens(rowSigner: str, liveSigner: str, key: str, sequence: int, onChain: int): bool =
  key == liveSigner and rowSigner != liveSigner and sequence > onChain
```

### A refused list its writer corrects is decided again

A refusal is final for the signer, but the writer of a list refused for any
reason other than `already_signed` may put the same row (the same network,
vault, kind and sequence) back to `ready` with corrected entries. The signer
then decides it again like any ready list and signs it if it is valid.

```quint
pure def rewritable(refusal: str): bool = refusal != "already_signed"
```

### Anyone reads the latest signed list of a prize vault

`GET /api/v1/prizes/:vault/attestation/:network` answers the kind, sequence,
chunks in signing order (each picks entry with its public reason), total,
count and attestation of the vault's latest `signed` list, and 404 when there
is none. On `solana-mainnet` the vault is the base58 prize address, matched
exactly as written, and an EVM address there answers 404; `?sequence=<n>`
selects that signed list instead of the latest, and the answer is the kind,
sequence, entries in the order they are committed (sources ascending by their
bytes), total, count, the list's root, the 64-byte signature as hex and the
base58 key that made it.

```quint
pure def answered(signedLists: int): bool = signedLists > 0
```

### A prize vault is never a project's monthly vault

A deployment recorded with `kind: "prize"` in a project's escrow deployments
is read only by the binding consent and the prize services. Every escrow
reader leaves it out: the served monthly deployment, month funding and its
promises, vault snapshots and totals, keeper escrow discovery, the fee
converter's vault list, the project's recorded-vault and funded flags, and
vault registration, which keeps prize entries when it records the escrow
vault. A prize vault takes no network slot from the project's one escrow per
network. Each prize deployment comes from its `prize_pots` record, which
feeds both the release (`snapshot.prizes[].deployment`) and the backend's
binding consent, so the two can never disagree.

```quint
pure def escrowReader(kind: str): bool = kind != "prize"
```
