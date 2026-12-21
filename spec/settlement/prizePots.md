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
`owner/name`; a network of `base-mainnet`, `robinhood-mainnet` or
`solana-mainnet`; a rule of
`split` or `picks`; a token that is the network's stablecoin or a reviewed
project token on that network (see "A pot pays in the network's stablecoin or
a reviewed project token"); a stated amount of 100 to 10,000,000 whole tokens
as a decimal string of the token's minor units, where one whole token is 10
to the power of the token's decimals; a window that starts no earlier than one day before the
request, ends after it starts and lasts at most 366 days; payout days of 14
to 90 (the contract's `MIN_PAYOUT_PERIOD` is 14 days); and at most 10 excluded
logins. Operator decision, 21 December 2026 (Drew): a `split` draft's window
starts and ends at 00:00 UTC and lasts at most 28 days, or up to 31 days only
when it ends on the 1st of a month, unless it is the window of an active external prize's
event for the project of all its repositories, and its payout days are 21 to
90; a `picks` draft keeps a window of up to 366 days and payout days of 14 to
90. A split list is written from a full read that covers the 35 days before it
runs. Full reads are made on Sundays and at the start of each month, so a
window of up to 28 days is always followed by a Sunday read that still covers
its start, and a longer one only when it ends where the month-start read
follows. Data reads are judged against whole days, so a split window that starts or ends off midnight could miss its read and never close. The data, the ratings and the 72-hour review can take more than 14
days to pass, so a short payout period or a long window could never close. The
first failing check, in the order title, description,
repositories, network, rule, token, amount, window, payout_days, excluded, names the
refusal.

```quint
pure val minWholeAmount = 100
pure val maxWholeAmount = 10000000
pure val minPayoutDays = 14
pure val maxPayoutDays = 90
pure def amountOk(amount: int, wholeToken: int): bool =
  amount >= minWholeAmount * wholeToken and amount <= maxWholeAmount * wholeToken
pure def payoutDaysOk(days: int): bool = days >= minPayoutDays and days <= maxPayoutDays
pure def windowOk(now: int, start: int, end: int): bool =
  start >= now - 86400 and end > start and end <= start + 366 * 86400
pure val maxSplitWindowDays = 31
pure val minSplitPayoutDays = 21
pure val anySplitWindowDays = 28
pure def wholeDays(start: int, end: int): bool = start % 86400 == 0 and end % 86400 == 0
pure def splitWindowOk(start: int, end: int, endsOnMonthStart: bool, eventWindow: bool): bool =
  eventWindow or (wholeDays(start, end) and
    end <= start + (if (endsOnMonthStart) maxSplitWindowDays else anySplitWindowDays) * 86400)
pure def payoutDaysOkFor(split: bool, days: int): bool =
  days >= (if (split) minSplitPayoutDays else minPayoutDays) and days <= maxPayoutDays
pure def lawOverThirtyOneRefused(start: int, end: int, endsOnMonthStart: bool): bool =
  end > start + maxSplitWindowDays * 86400 implies not(splitWindowOk(start, end, endsOnMonthStart, false))
pure def lawMiddleWindowNeedsMonthStart(start: int, end: int, endsOnMonthStart: bool): bool =
  (wholeDays(start, end) and end > start + anySplitWindowDays * 86400 and end <= start + maxSplitWindowDays * 86400) implies
    (splitWindowOk(start, end, endsOnMonthStart, false) == endsOnMonthStart)
pure def lawShortWindowAlwaysAllowed(start: int, end: int, endsOnMonthStart: bool): bool =
  (wholeDays(start, end) and end <= start + anySplitWindowDays * 86400) implies splitWindowOk(start, end, endsOnMonthStart, false)
pure def lawThirtyOneDaysAllowed(start: int): bool =
  start % 86400 == 0 implies
    (splitWindowOk(start, start + maxSplitWindowDays * 86400, true, false) and
     not(splitWindowOk(start, start + maxSplitWindowDays * 86400, false, false)))
pure def lawOffMidnightRefused(start: int, end: int, endsOnMonthStart: bool): bool =
  not(wholeDays(start, end)) implies not(splitWindowOk(start, end, endsOnMonthStart, false))
pure def lawEventWindowExempt(start: int, end: int, endsOnMonthStart: bool): bool =
  splitWindowOk(start, end, endsOnMonthStart, true)
pure def lawPicksPayoutDaysUnchanged(days: int): bool = payoutDaysOkFor(false, days) == payoutDaysOk(days)
pure def lawShortSplitPayoutRefused(days: int): bool =
  (days < minSplitPayoutDays implies not(payoutDaysOkFor(true, days))) and
  ((days >= minSplitPayoutDays and days <= maxPayoutDays) implies payoutDaysOkFor(true, days))
```

### A pot pays in the network's stablecoin or a reviewed project token

A draft that names no token pays in the network's stablecoin (USDC on Base,
USDG on Robinhood Chain). A draft may instead name a project token from the
reviewed list for its network, which records each token's address, symbol and
decimals; any other address is refused as `token`. The list starts with SLOP
on Robinhood Chain. A token joins the list only together with the registrar
allowing it on that network's prize factory, since the factory refuses a
prize in any other token. On `solana-mainnet` the only token is USDC, named by
its mint exactly as written (a base58 address is case-sensitive), and the list
holds no project token there. The stated amount, deposits, awards and the 2%
taken from money returned to the sponsor are all in the pot's own token, and
the pot's pages show amounts in that token's decimals and symbol (operator
decision, 10 December 2026).

```quint
pure def tokenOk(named: bool, stablecoin: bool, reviewed: bool): bool = not(named) or stablecoin or reviewed
```

### A pot's repositories are all listed projects when it is created

Each repository must belong to an active listed Slop project at creation, and
the record stores the project, full name and GitHub id of each. Two names that
resolve to the same GitHub repository, an alias included, are refused as
`repositories`. The sponsor's
account, up to 10 further logins the sponsor lists, and the team accounts
`drew-dot-com` and `lalalune` are excluded from every split and every pick.
So is the founder named by the pledge of an external prize on any of the
pot's projects ([projects](../backend/projects.md)), whoever sponsors the
pot: the record stores the founders at creation, and each split, each
standing and each batch of picks also reads them from the projects as they
then stand, so a project that became a prize after the pot was made bars its
founder too. A project that cannot be read stops the split or the batch.

```quint
pure val teamLogins = Set("drew-dot-com", "lalalune")
pure def repositoriesOk(count: int, distinctGithubIds: int, allActiveListed: bool): bool =
  allActiveListed and distinctGithubIds == count
pure def excludedLogins(sponsor: str, listed: Set[str], founders: Set[str]): Set[str] =
  listed.union(Set(sponsor)).union(teamLogins).union(founders)
pure def lawAPrizeFounderIsExcluded(sponsor: str, listed: Set[str], founder: str): bool =
  excludedLogins(sponsor, listed, Set(founder)).contains(founder)
```

### A pot is an external prize's contributor pool when it splits that project's work over its event

A pot is the contributor pool of an external prize that records its event
([projects](../backend/projects.md)) when it is a registered split pot, every
repository it stores belongs to that project, and its window is the event's:
it starts at the event's start and ends at its deadline, each taken to the
whole second. Nothing is stored for this, so a pot never becomes the pool of
a second event and a project without an event has none. Several pots may be
pools of one event. `GET /api/v1/prizes?project=<id>` answers the funded ones
among the first 100 pools of that project registered, in that order; a
pool that is not funded, or whose vault cannot be read, is left out, so
nobody can put an unfunded amount on a project's page. A pool's list is scored
as any split pot's, below, and not from the event's stored standing
([rolling ledger](../points/window.md)), so a later penalty or correction can
make the two differ. The project and cycle
pages name each with its amount, its window, where its split stands, its own
page with the frozen list, and its vault on the network's explorer, which
shows every deposit and payment.

While the event has not ended, and until a pot for it can no longer be
created, the project's page links to `/prizes/new?project=<id>`. That form
starts a split pot with the project's repositories, at most 20, and the
event's window already chosen and fixed. A project that is not an active
external prize with an event opens the ordinary form.

```quint
pure def eventPool(status: PotStatus, rule: str, windowStart: int, windowEnd: int, eventStart: int, deadline: int, onlyThisProject: bool): bool =
  status == Registered and rule == "split" and onlyThisProject and windowStart == eventStart and windowEnd == deadline
pure def poolStartable(now: int, eventStart: int, deadline: int): bool = windowOk(now, eventStart, deadline) and now < deadline
pure def lawAnotherWindowIsNoPool(windowStart: int, windowEnd: int, eventStart: int, deadline: int): bool =
  (windowStart != eventStart or windowEnd != deadline) implies
    not(eventPool(Registered, "split", windowStart, windowEnd, eventStart, deadline, true))
pure def lawPicksAreNoPool(status: PotStatus, eventStart: int, deadline: int): bool =
  not(eventPool(status, "picks", eventStart, deadline, eventStart, deadline, true))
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
factory. On `solana-mainnet` the vault is the prize account of the reviewed
`slop-prize` program and the reviewed program takes the factory's place. The
vault address is unique across records. No write route answers while no
reviewed prize factory, or on Solana no reviewed prize program, exists for the
network: it answers 409 `prizes_not_open`, so a Solana draft is refused until
a program is reviewed. A repeated creation request with the same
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
authority and split signer are the vault's live ones. On `solana-mainnet` the
hash is the creation transaction's base58 signature, 64 bytes decoded, kept as
written. The finalized transaction must have succeeded and carry a
`create_prize` instruction of the reviewed program for the record's `prizeId`
whose owner signed it and is a Solana wallet registered to the sponsor; a
creation by any other wallet answers 422 `creation_wallet` and returns the
record to `draft` without a stored hash. The prize account it derives must
verify against the reviewed program, and its window, payout deadline, rule,
mint and stated amount must equal the record's, or the answer is 422
`vault_mismatch` as above. The record then stores the prize address as its
vault and a Solana prize pin as its deployment. If the stored hash was
replaced while the creation was being read, the answer is the record as it now
stands. The sponsor's page asks again until the record is registered; on a 422
it stops, returns to the draft view and shows the refusal's text (operator
decision, 13 December 2026).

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

`GET /api/v1/prizes?all=1` returns every registered record with its pinned
deployment, without a limit or a chain read. The release registry snapshot
carries each as `{ id, deployment }` and none from an origin that answers 404.
The prize attesters and split signer learn of a new pot at the first release
whose snapshot includes it. Wallet binding consent reads registered prize
deployments directly. A keeper configured with the site origin can discover
new pots on its network on its next successful registry read. It verifies
each against the reviewed factory or Solana program before use.
On every prize network the prize attester's run, before its bindings, records
each finalized committed award of a registered pot whose deployment verifies,
frozen or not, as a reserved payout of that pot the contributor can authorize,
and marks it paid once the chain records its payment.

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

On EVM, a pick's source digest is the keccak256 of the packed string
`slop-prize-pick-v1`, the vault address, the batch as a 32-bit integer and the
winner's GitHub id as a 64-bit integer. On `solana-mainnet` the vault is the
prize address and the hash is sha256 of the same fields as the program reads
them, the batch and the id little-endian; the digest is the batch as a 4-byte
big-endian integer followed by the first 28 bytes of that hash, so every source
of a later batch is above every source of an earlier one, as the program's
rising-source check needs. A batch is `picksBatches() + 1`, holds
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
pick names the sponsor, a sponsor-listed account, a team account
or a prize founder (`excluded_actor`); one account is picked twice (`duplicate`); or the amounts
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

## Story: Score a split pot's window into a ready award list

> As a contributor to a split pot's repositories, I want the pot split by the
> same rules as a monthly pool, written only once the window's data is
> complete, so the money follows the work and nobody picks the winners.

Operator decision, 8 December 2026 (Drew): a split pot pays at most the 500
accounts with the most points, splits the vault's whole free balance at close
(top-ups included), adds no public hold beyond the 72-hour review on chain,
and waits up to seven days after the window for pull requests still at
provisional credit before splitting with that credit.

### A window's weight sums the monthly weights of each project and month it touches

A revision counts toward a pot when its award happened in
`[window_start, window_end)`, its project is one of the pot's projects and
the repository named by its source URL is one of the pot's repositories or a
registry alias of one, compared without case. The counted revisions are
grouped by project and by the calendar month of their award; each group goes
through the same monthly weight rule as a monthly pool, and an account's
window weight is the sum of its group weights. Team accounts, the pot's
excluded accounts, its prize founders and each project's payout exclusions for a month the window
touches get no weight. A window equal to one closed calendar month over all of
a project's repositories gives that month's weights.

```quint
pure def counted(occurredAt: int, windowStart: int, windowEnd: int, listedProject: bool, listedRepository: bool): bool =
  occurredAt >= windowStart and occurredAt < windowEnd and listedProject and listedRepository
pure def windowWeight(groupWeights: List[int]): int = groupWeights.foldl(0, (sum, weight) => sum + weight)
pure def lawOutsideWindowNotCounted(occurredAt: int, windowStart: int, windowEnd: int): bool =
  (occurredAt < windowStart or occurredAt >= windowEnd) implies not(counted(occurredAt, windowStart, windowEnd, true, true))
```

### At most the 500 highest weights share the free balance

The accounts with positive weight are ranked by weight, highest first, ties
broken by the lower GitHub id; the first 500 are kept and share the vault's
whole free balance by the shared allocator, so the share of an account left
out goes to the kept ones. An award of zero after allocation is dropped. On EVM, each
award's source digest is the keccak256 of the packed string
`slop-prize-split-v1`, the vault address and the account's GitHub id as a
64-bit integer, so one account has one award per pot. On `solana-mainnet` the
vault is the prize address and the digest is sha256 of the same fields, the id
little-endian.

```quint
pure val maxRecipients = 500
pure def kept(count: int): int = if (count > maxRecipients) maxRecipients else count
pure def cut(count: int): int = if (count > maxRecipients) count - maxRecipients else 0
pure def lawKeptPlusCut(count: int): bool = count >= 0 implies kept(count) + cut(count) == count
pure def lawNeverOverLimit(count: int): bool = kept(count) <= maxRecipients
```

### A list is written only once the window is over and its data is complete

Operator decision, 21 December 2026 (Drew): the window's data is complete in
either way the monthly close accepts (spec/settlement/monthly.md, "A month is
proposed only from a full read made after it ended, or from a strict batch"),
applied to the window: the newest batch was generated at or after the window's
end and a full read made after the end stands for every pot repository from
its first counted moment to the end, or the newest strict batch does so by
strict ranges; a pull request in the window that is held or left out keeps the
pot waiting. Full reads are made weekly, on Sunday, and at the start of each
month, and other data runs are partial, so a window that does not end on a
month start waits for the next Sunday full read, up to about a week; if that
read fails, a window near the 28-day limit may never be covered and returns to
the sponsor at the backstop. A calendar-month window is read at the month
start and has about four days of margin.

`POST /api/v1/operator/prize-splits`, answered only for the operator feed key
and otherwise not found, selects up to ten registered split pots across
networks. It skips pots last recorded as `committed` or `missed`, takes
unchecked pots first, then those checked longest ago. A scoring failure
returns `failed`. When that result is saved, the pot waits its turn again.
For pots with a reviewed factory or Solana program it decides one step
for each, in this order: the window is still open; the factory is frozen; the
split is committed; a proposed round is neither objected nor voided; the next
round already has a list the signer has not refused for a correctable reason
(only `over_balance` and `source_used` are correctable); the signer refused
the next round as too close to the backstop, or the backstop margin has
passed (missed); the data is not complete; a
pull request in the window by an account the pot can pay is still at
provisional credit and the window ended less than seven days ago; the free balance is zero; otherwise one
`ready` split list is written for round plus one, unless no account has
weight, when nothing is written. Of two calls that race for
one round, only one list is written. The last step of each pot is kept for
`GET` with the same key.

```quint
type SplitStep = WindowRunning | FactoryFrozen | SplitCommitted | SplitPending | ListExists | Missed | DataIncomplete | RatingsPending | Unfunded | WriteList
pure val ratingWaitSeconds = 604800
pure val signerMarginSeconds = 345600
pure val backstopSeconds = 7776000
pure def correctable(refusal: str): bool = refusal == "over_balance" or refusal == "source_used"
pure def splitStep(now: int, windowEnd: int, frozen: bool, committed: bool, round: int, closedRound: bool, nextStatus: str, nextRefusal: str, dataComplete: bool, provisional: bool, freeBalance: int): SplitStep =
  if (now < windowEnd) WindowRunning
  else if (frozen) FactoryFrozen
  else if (committed) SplitCommitted
  else if (round > 0 and not(closedRound)) SplitPending
  else if (nextStatus == "refused" and nextRefusal == "too_close_to_backstop") Missed
  else if (nextStatus != "none" and not(nextStatus == "refused" and correctable(nextRefusal))) ListExists
  else if (now + signerMarginSeconds >= windowEnd + backstopSeconds) Missed
  else if (not(dataComplete)) DataIncomplete
  else if (provisional and now < windowEnd + ratingWaitSeconds) RatingsPending
  else if (freeBalance <= 0) Unfunded
  else WriteList
pure def lawNeverWrittenEarly(now: int, windowEnd: int): bool =
  now < windowEnd implies splitStep(now, windowEnd, false, false, 0, true, "none", "", true, false, 1) == WindowRunning
pure def lawIncompleteWaits(now: int, windowEnd: int): bool =
  (now >= windowEnd and now + signerMarginSeconds < windowEnd + backstopSeconds) implies
    splitStep(now, windowEnd, false, false, 0, true, "none", "", false, false, 1) == DataIncomplete
pure def lawRatingsWaitAtMostAWeek(now: int, windowEnd: int): bool =
  (now >= windowEnd + ratingWaitSeconds and now + signerMarginSeconds < windowEnd + backstopSeconds) implies
    splitStep(now, windowEnd, false, false, 0, true, "none", "", true, true, 1) == WriteList
pure def lawPendingRoundNotRescored(now: int, windowEnd: int): bool =
  now >= windowEnd implies splitStep(now, windowEnd, false, false, 1, false, "none", "", true, false, 1) == SplitPending
```

### An objected or voided round is scored again as the next round, and a missed pot waits for the backstop

A round the sponsor objected to or the registrar voided is scored again from
the current data and written as the next round. A pot past the margin, or
whose list the signer refused as too close to the backstop, is missed: no list
is written, nothing pages, and its money stays locked until the backstop, when
it returns to the sponsor less the fee.

```quint
pure def lawMissedIsFinal(now: int, windowEnd: int): bool =
  now >= windowEnd implies splitStep(now, windowEnd, false, false, 0, true, "refused", "too_close_to_backstop", true, false, 1) == Missed
```

## Story: Anyone sees a split pot's standings and its proposed split

> As a contributor or a sponsor, I want to see who leads a split pot while it
> runs and exactly who gets what once it closes, so the split is public
> before any money moves.

### Standings are labelled not final, and a written list is shown as it is

`GET /api/v1/prizes/:id/standings` answers for a registered split pot. While
the window is open it ranks accounts by the window's weight so far, each with
its share of points and an estimate from the stated amount, labelled "Live
standings, not final. Amounts are set when the window closes and the data for
it is complete." Once a list for the pot's newest round exists, ready or
signed, it shows that list's logins and amounts, its round and how many
accounts were left out by the limit. A missed pot says no split was proposed
in time and the money stays locked until the backstop, then returns to the
sponsor less the fee. No wallet address is ever shown.

```quint
type StandingsView = LiveStandings | ProposedSplit | MissedSplit | NotScored
pure def standingsView(now: int, windowEnd: int, hasList: bool, missed: bool): StandingsView =
  if (missed) MissedSplit
  else if (hasList) ProposedSplit
  else if (now < windowEnd) LiveStandings
  else NotScored
```

## Story: A Solana prize step is prepared by the server and checked by the page

> As a sponsor or a funder of a Solana pot, I want Slop to prepare each
> transaction I sign and my page to rebuild it before my wallet opens, so that
> I sign only the step I asked for, exactly as the program expects it.

### Slop prepares one unsigned step and the page signs it only when its own rebuild is identical

`POST /api/v1/prizes/:id/solana/step` takes the connected wallet and one
action: `create`, `deposit`, `object`, `withdraw` or `picks`, with an amount
for a deposit or a withdrawal and an optional picks batch. Slop answers the
step it chose, the unsigned legacy transaction with the wallet as fee payer
and a fresh blockhash, and the plan: the exact facts that rebuild the step's
instructions. Every prepared transaction starts with its own compute unit
limit and price. The page rebuilds the instructions from the plan with the
same code and asks the wallet to sign only when the rebuilt transaction equals
the prepared one byte for byte. Nothing is prepared while no reviewed Solana
prize program exists (409 `prizes_not_open`). A deposit is open to anyone with
a wallet; every other action must come from this site as a JSON request, as
for a signed-in write (403 `origin_forbidden` otherwise), and needs the
sponsor's session (401 without one, 403 `not_sponsor` for another account),
and a pot that is not registered is answered 404 `not_found` to
anyone but its sponsor. The checks run in this order: `create` on a pot that is no longer
a draft is refused 409 `already_created` and after its window end 409
`window_ended`, and `create` from a wallet that is not one of the sponsor's
registered Solana payment wallets is refused 409 `creation_wallet`, since
registration would refuse that creation; any other action on a pot that is not registered, or registered with no
recorded owner, is refused 409 `not_registered`; a deposit after the window end is refused 409
`window_ended`; `object`, `withdraw` and `picks` from any wallet but the
pot's owner are refused 409 `not_owner`; a withdrawal the program would
refuse as locked is refused 409 `locked`; an objection with no proposed split
still in its review, or after the pot's one objection, is refused 409
`nothing_to_object`; and picks with no signed list for the batch are refused
409 `no_signed_list`. A malformed wallet, amount or batch, or an amount above
the free balance for a withdrawal, is refused 422 `invalid_step`. A deposit is
prepared even when the wallet has no token account for the mint; the wallet's
own simulation refuses it.

```quint
type StepRefusal = StepOk | StepNotOpen | AlreadyCreated | NotRegistered | WindowEnded | NotOwner | Locked | NothingToObject | NoSignedList
pure def withdrawableNow(now: int, windowEnd: int, payoutDeadline: int, picks: bool, splitCommitted: bool): bool =
  now >= windowEnd + backstopSeconds or (now >= payoutDeadline and (picks or splitCommitted))
pure def preparedRefusal(asked: str, open: bool, status: PotStatus, now: int, windowEnd: int, isOwner: bool, withdrawable: bool, objectable: bool, signedList: bool): StepRefusal =
  if (not(open)) StepNotOpen
  else if (asked == "create" and status != Draft) AlreadyCreated
  else if (asked == "create" and now >= windowEnd) WindowEnded
  else if (asked == "create") StepOk
  else if (status != Registered) NotRegistered
  else if (asked == "deposit" and now >= windowEnd) WindowEnded
  else if (asked == "deposit") StepOk
  else if (not(isOwner)) NotOwner
  else if (asked == "withdraw" and not(withdrawable)) Locked
  else if (asked == "withdraw") StepOk
  else if (asked == "object" and not(objectable)) NothingToObject
  else if (asked == "object") StepOk
  else if (signedList) StepOk
  else NoSignedList
pure def lawClosedPreparesNothing(asked: str, status: PotStatus, now: int, windowEnd: int): bool =
  preparedRefusal(asked, false, status, now, windowEnd, true, true, true, true) == StepNotOpen
pure def lawOnlyTheOwnerWithdraws(now: int, windowEnd: int): bool =
  preparedRefusal("withdraw", true, Registered, now, windowEnd, false, true, true, true) == NotOwner
```

### Deposit steps are limited for each caller address

A deposit step needs no session and each one costs Slop chain reads, so
deposit steps are counted for each caller address, across all prizes: a
caller address is prepared at most 20 deposit steps in any 10 minutes, and a
further one is refused 429 `too_many_requests` before the pot or the chain is
read. Every deposit request counts, refused ones included. The count is kept
in the serving instance's memory, so it bounds each instance and restarts
with it. Steps that need the sponsor's session are not counted. Operator
decision, 13 December 2026 (Drew).

```quint
pure val depositPrepareLimit = 20
pure val depositPrepareWindowSeconds = 600
pure def depositPrepareAdmitted(recent: int): bool = recent < depositPrepareLimit
pure def lawDepositLimitHolds(recent: int): bool =
  depositPrepareAdmitted(recent) implies recent + 1 <= depositPrepareLimit
```

### Picks resume from the sponsor's staging account

The picks step is chosen from the owner's own staging account for the prize,
read at a confirmed block, against the signed list of the batch, which is the
vault's next batch; a request naming any other batch is refused 422
`invalid_step`, and a signed list with no entries counts as no signed list
(409 `no_signed_list`). With no staging account the
step opens it (`picks-open`). A staging account holding a strict prefix of the
list, matched by its count, total and root, stages the next entries from that
offset, at most 15 per transaction (`picks-stage`); a stage step with no
entries or more than 15 is never built. A staging account holding
the whole list commits it: the split signer's Ed25519 attestation of the
batch, immediately followed by `commit_picks` (`picks-commit`). A staging
account holding anything else is closed (`picks-restart`), after which the
next request opens it again.

```quint
type PicksStep = PicksOpen | PicksStage | PicksCommit | PicksRestart
pure val stagedPerStep = 15
pure def picksStep(staged: bool, prefix: bool, stagedCount: int, listCount: int): PicksStep =
  if (not(staged)) PicksOpen
  else if (not(prefix) or stagedCount > listCount) PicksRestart
  else if (stagedCount == listCount) PicksCommit
  else PicksStage
pure def stagedUntil(offset: int, listCount: int): int =
  if (offset + stagedPerStep < listCount) offset + stagedPerStep else listCount
pure def lawStagingNeverPassesTheList(offset: int, listCount: int): bool =
  (offset >= 0 and offset < listCount) implies (stagedUntil(offset, listCount) > offset and stagedUntil(offset, listCount) <= listCount)
pure def lawWholeListCommits(count: int): bool =
  count > 0 implies picksStep(true, true, count, count) == PicksCommit
```
