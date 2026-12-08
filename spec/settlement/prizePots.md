# Prize pots

A prize pot is a sum a sponsor locks in a prize vault (see the
[prize vault contract](../contracts/evmPrize.md)) for work merged on listed
Slop projects inside a dated window. Slop keeps one record per pot in
`prize_pots`, written by the sponsor's creation request and completed when the
vault is registered. A pot is awarded either by a split of merged work or by
the sponsor's own picks, with the [split signer](./prizeSigner.md) attesting
each list. Slop never describes a pot as audited, guaranteed or a bounty.

Operator decision, 7 December 2026 (Drew): pots open on a network only once a
reviewed prize factory is published for it.

## Story: Create a prize pot

> As a sponsor, I want to describe a pot in one request and have Slop refuse
> it before any money moves, so that the vault I create matches what the page
> will promise.

### A draft outside any bound is refused with one fixed code

A draft has a title of 4 to 80 characters and a description of 20 to 2,000
characters, both plain text; 1 to 20 distinct repositories written as
`owner/name`; a network of `base-mainnet` or `robinhood-mainnet`; a rule of
`split` or `picks`; a stated amount of 100 to 10,000,000 tokens as a decimal
string of minor units; a window that starts no earlier than one day before the
request, ends after it starts and lasts at most 366 days; payout days of 14
to 90 (the contract's `MIN_PAYOUT_PERIOD` is 14 days); and at most 10 excluded
logins. The first failing check, in the order title, description,
repositories, network, rule, amount, window, payout_days, excluded, names the
refusal.

```quint
pure val minAmount = 100000000
pure val maxAmount = 10000000000000
pure val minPayoutDays = 14
pure val maxPayoutDays = 90
pure def amountOk(amount: int): bool = amount >= minAmount and amount <= maxAmount
pure def payoutDaysOk(days: int): bool = days >= minPayoutDays and days <= maxPayoutDays
pure def windowOk(now: int, start: int, end: int): bool =
  start >= now - 86400 and end > start and end <= start + 366 * 86400
```

### A pot's repositories are all listed projects when it is created

Each repository must belong to an active listed Slop project at creation, and
the record stores the project, full name and GitHub id of each. Two names that
resolve to the same GitHub repository, an alias included, are refused as
`repositories`. The sponsor's
account, up to 10 further logins the sponsor lists, and the team accounts
`drew-dot-com` and `lalalune` are excluded from every split and every pick.

```quint
pure val teamLogins = Set("drew-dot-com", "lalalune")
pure def repositoriesOk(count: int, distinctGithubIds: int, allActiveListed: bool): bool =
  allActiveListed and distinctGithubIds == count
pure def excludedLogins(sponsor: str, listed: Set[str]): Set[str] = listed.union(Set(sponsor)).union(teamLogins)
```

### A pot's identifier is derived from its record

The vault's `prizeId` is the keccak256 of the packed strings `slop-prize-v1`
and the record id, and the rule is encoded 0 for `split` and 1 for `picks`,
the order of the contract's award rule.

```quint
pure def ruleCode(rule: str): int = if (rule == "split") 0 else 1
```

## Story: Register the vault of a prize pot

> As a sponsor, I want the record to follow my creation transaction to its
> vault, so that the pot's page opens only for a vault Slop has verified.

### A record moves from draft to sent to registered, and only while prizes are open

A record is `draft` until the sponsor sends the creation transaction, `sent`
once its hash is stored, and `registered` once the vault, its owner and the
pinned deployment have been read at a finalized block through the reviewed
factory. The vault address is unique across records. No write route answers
while no reviewed prize factory exists for the network: it answers 409
`prizes_not_open`. A repeated creation request with the same
request key from the same sponsor answers the record it made; the key is
refused for any other account. The creation transaction of a draft is shown
only to its sponsor and only while prizes are open on its network, and only
while its window has not ended: a draft whose window end has passed can no
longer be created on chain, and its page asks the sponsor to start a new pot
instead. A `draft` or `sent` record is answered only to its sponsor; anyone
else is answered 404 `not_found`, as for a record that does not exist.

```quint
type PotStatus = Draft | Sent | Registered
pure def nextStatus(status: PotStatus): PotStatus =
  match status {
    | Draft => Sent
    | Sent => Registered
    | Registered => Registered
  }
pure def prizesOpen(reviewedFactories: int): bool = reviewedFactories > 0
pure def potVisible(status: PotStatus, isSponsor: bool): bool = status == Registered or isSponsor
pure def creatable(status: PotStatus, now: int, windowEnd: int): bool = status == Draft and now < windowEnd
```

### Registration reads the creation at a finalized block and clears a mismatch back to draft

Only the sponsor registers a record. The request stores the creation
transaction hash and moves a `draft` record to `sent`; a later request without
a hash resumes from the stored one. The sponsor may enter the hash by hand in
either `draft` or `sent`, and a different hash replaces the stored one and
restarts the time it was stored. When the network knows neither a receipt nor
the transaction ten minutes or more after its hash was stored, the record
returns to `draft` without a stored hash and the answer is 422
`transaction_unknown`; before then the answer is 202 with status `sent`. Until the creation's block is finalized the
answer is 202 with status `sent`. At a finalized block the receipt must carry
exactly one `PrizeCreated` event of the reviewed factory for the record's
`prizeId`, the factory must map that owner and `prizeId` to the vault, the
vault must verify against the reviewed factory, and its window start, window
end, payout deadline, rule, token and stated amount must equal the record's.
Anything else answers 422 `vault_mismatch` and returns the record to `draft`
without a stored hash. A registered record stores the vault, its owner and the
pinned deployment, whose project id is the record id and whose identity
authority and split signer are the vault's live ones. If the stored hash was
replaced while the creation was being read, the answer is the record as it now
stands.

```quint
type Registration = Pending | Matched | Mismatched | Forgotten
pure val forgetSeconds = 600
pure def creationRead(known: bool, storedFor: int): Registration =
  if (not(known) and storedFor >= forgetSeconds) Forgotten else Pending
pure def afterRegistration(status: PotStatus, read: Registration): PotStatus =
  if (status == Registered) Registered
  else match read {
    | Pending => Sent
    | Matched => Registered
    | Mismatched => Draft
    | Forgotten => Draft
  }
```

### Registered deployments reach the attesters, binding consent and the keeper

`GET /api/v1/prizes?all=1` answers every registered record, with no limit on
their number, with its pinned deployment and reads no chain. The release
registry snapshot carries each as `{ id, deployment }` for the prize attesters,
and none from an origin that answers 404 for that read; wallet binding consent serves a
registered prize vault as a prize deployment; and a keeper given the site
origin serves every registered pot on its network, each still verified against
the reviewed factory before use.

```quint
pure def servedPrize(status: PotStatus, hasDeployment: bool): bool =
  status == Registered and hasDeployment
```

## Story: List funded prize pots

> As a contributor, I want the pots page to show only pots that hold their
> money, so that I never chase a prize that is not there.

### A pot is funded when it holds its stated amount

A pot is funded when the vault's `totalDeposited` is at least its stated
amount. `/prizes` shows open pots: it takes the 100 most recently registered
pots whose window has not ended, newest registration first, reads the vault
of those alone, and lists the funded ones among them. An unfunded pot opens by
its direct link and reads "Not funded yet". The vault is read at the latest
block, at most once a minute per vault, except that the sponsor's own read of
a pot reads it fresh, so the page shows what the sponsor's last transaction
changed; a failed read answers the record without its chain facts and never
counts it as funded. The chain facts carry whether the sponsor's one split
objection is used, and the page offers the objection only while it is not.
The stated amount, the funding and the lock are shown only for a registered
pot. Wording for the lock is "Locked until <date>: nobody, Slop included, can
take this money out before then except as awards."

```quint
pure val listLimit = 100
pure def funded(totalDeposited: int, statedAmount: int): bool = totalDeposited >= statedAmount
pure def listed(status: PotStatus, now: int, windowEnd: int, isFunded: bool): bool =
  status == Registered and now < windowEnd and isFunded
```

## Story: Sponsor picks name their source

> As a sponsor of a picks pot, I want each pick to be bound to the vault, the
> batch and the person, so that a signed pick cannot be replayed elsewhere.

### A pick's source digest binds the vault, the batch and the winner

A pick's source digest is the keccak256 of the packed string
`slop-prize-pick-v1`, the vault address, the batch as a 32-bit integer and the
winner's GitHub id as a 64-bit integer. A batch is `picksBatches() + 1`, holds
at most 50 picks, and each pick carries a reason of 20 to 500 characters.

```quint
pure def pickBatchOk(count: int, reasonLengths: List[int]): bool =
  count >= 1 and count <= 50 and reasonLengths.length() == count and
  reasonLengths.foldl(true, (ok, n) => ok and n >= 20 and n <= 500)
```

### A picks batch is refused with one fixed code

Only the pot's sponsor submits picks (`not_sponsor`). A batch is refused, at
the first failing check, in this order: the pot is not a registered picks pot
(`not_picks`); its window has not ended (`window_open`); the payout deadline
has passed (`past_deadline`); it holds fewer than 1 or more than 50 picks
(`too_many`); a reason, trimmed, is not 20 to 500 characters of plain text on
one line (`reason_missing`); an amount is not a positive whole number of minor
units (`over_balance`); the batch is not a whole number from 1 to 2^32 - 1
equal to the vault's `picksBatches() + 1`, read fresh from the chain
(`wrong_batch`); a login is not a GitHub account (`unknown_account`); a
pick names the sponsor, a sponsor-listed account or a team account
(`excluded_actor`); one account is picked twice (`duplicate`); or the amounts
add up to more than the vault's live free balance (`over_balance`). The checks
of the request alone come before the chain is read. A valid batch becomes one
`ready` picks list for that sequence, each entry carrying the pick's GitHub
id and login, amount, source digest and trimmed reason, with the pot's
excluded ids, and is answered 201. A submit for a batch that already has a
list answers that list as it is, 200, when its picks are the same accounts,
amounts and reasons in the same order, and is refused 409 `picks_pending`
when they differ, so a corrected pick is never silently dropped; unless the
signer refused the list for a reason other than `already_signed`: then the
list is written again with the new picks and goes back to `ready`. Of two
submits that race for one batch, only the one that wrote the list is answered
201.

```quint
type PicksCheck = PicksOk | NotPicks | WindowOpen | PastDeadline | WrongBatch | TooMany | ReasonMissing | UnknownAccount | ExcludedActor | Duplicate | OverBalance
pure def picksCheck(isPicks: bool, now: int, windowEnd: int, payoutDeadline: int, batch: int, batches: int, count: int, reasonsOk: bool, known: bool, excluded: bool, duplicate: bool, total: int, freeBalance: int, amountsPositive: bool): PicksCheck =
  if (not(isPicks)) NotPicks
  else if (now < windowEnd) WindowOpen
  else if (now >= payoutDeadline) PastDeadline
  else if (count < 1 or count > 50) TooMany
  else if (not(reasonsOk)) ReasonMissing
  else if (not(amountsPositive)) OverBalance
  else if (batch != batches + 1) WrongBatch
  else if (not(known)) UnknownAccount
  else if (excluded) ExcludedActor
  else if (duplicate) Duplicate
  else if (total > freeBalance) OverBalance
  else PicksOk
pure def picksRewritable(status: str, refusal: str): bool = status == "refused" and refusal != "already_signed"
type PicksResubmit = Rewrite | AnswerStored | PicksPending
pure def picksResubmit(status: str, refusal: str, samePicks: bool): PicksResubmit =
  if (picksRewritable(status, refusal)) Rewrite
  else if (samePicks) AnswerStored
  else PicksPending
```

### The sponsor follows a picks list to its signature or its refusal

`GET /api/v1/prizes/:id/picks/:batch` answers the pot's sponsor the list of
that batch: its status, the signer's refusal when it was refused, and each
pick's login, GitHub id, amount and reason; 403 `not_sponsor` to anyone else
and 404 `not_found` when the batch has no list. The sponsor's page follows it:
on `refused` it stops waiting and shows the refusal, and on `signed` it shows
the login, amount and reason of every entry of the attestation it is about to
commit before offering the commit.

```quint
type PicksWait = KeepWaiting | ShowRefusal | OfferCommit
pure def picksWait(status: str): PicksWait =
  if (status == "refused") ShowRefusal else if (status == "signed") OfferCommit else KeepWaiting
```
