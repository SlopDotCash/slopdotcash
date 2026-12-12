# Reserved awards feed

PRD section 9 (operator decision, 17 November 2026): when a month is paid
from a project vault, an award stays reserved while its contributor has no
confirmed payout wallet on the vault's network or has not authorized the
payout. The scheduled payments run reminds each such contributor once per
award (issue #4070), and this private feed shows the operator who is still
waiting and who has not been reached. The feed names accounts only and changes no payment
state; the reminder writes only notices. Sources at development `8660a6121`:
`backend/payments/reserved-awards-feed.ts` (`bearerTokenAuthorized`,
`readReservedAwards`, `handleReservedAwardsFeed`), its route in
`functions/api/v1/[[path]].ts`, `backend/payments/reserved-awards-feed.test.ts`
and the retained model `formal/models/api/api_reserved_awards_feed.qnt`. The
reserved obligations themselves are [payment dispatch](./paymentDispatch.md)
and [monthly allocations](./monthly.md); the operator secret check is shared
by every private operator route, among them the [protected-months
read](../points/protectedMonths.md), each with its own secret.

## Story: Remind contributors whose funded award is still reserved

> As an operator service, I want the accounts whose funded award waits on
> their own wallet or authorization, so that I can remind them without
> learning what they are owed or where it would be paid.

### The feed opens only for the exact configured bearer secret and is otherwise not found

`/api/v1/operator/reserved-awards`, with or without a trailing slash,
answers only a request whose `Authorization` header equals
`Bearer <OPERATOR_FEED_TOKEN>`. The header is compared in constant time
against the configured value, or against a stand-in of the minimum length
when the secret is unset, so the time taken does not show whether the
secret exists; a secret shorter than 32 characters counts as unset. Without
the secret, without a token or with any other token, the request falls
through to the API's ordinary not-found answer, so the route cannot be told
apart from a path that does not exist. With the right token a method other
than `GET` or `HEAD` answers 405 `method_not_allowed`; a read answers
`{ schema: "slop-reserved-awards-v1", generatedAt, unnotified, awards }` with
`Cache-Control: no-store`, and a failed read answers the API's ordinary
error.

```quint
type FeedAnswer = FeedNotFound | FeedMethodNotAllowed | FeedListing | FeedUnavailable
pure val minimumTokenLength = 32
pure val reservedAwardsSchema = "slop-reserved-awards-v1"
pure def feedOpen(secretLength: int, presentedMatches: bool): bool = secretLength >= minimumTokenLength and presentedMatches
pure def feedAnswer(secretLength: int, presentedMatches: bool, readRequest: bool, listingRead: bool): FeedAnswer =
  if (not(feedOpen(secretLength, presentedMatches))) FeedNotFound
  else if (not(readRequest)) FeedMethodNotAllowed
  else if (listingRead) FeedListing
  else FeedUnavailable
pure def lawClosedFeedAnswersNothing(secretLength: int, presentedMatches: bool, readRequest: bool, listingRead: bool): bool =
  not(feedOpen(secretLength, presentedMatches)) implies feedAnswer(secretLength, presentedMatches, readRequest, listingRead) == FeedNotFound
pure def lawShortSecretNeverOpens(secretLength: int, presentedMatches: bool): bool =
  secretLength < minimumTokenLength implies not(feedOpen(secretLength, presentedMatches))
pure val secretLengthValues = Set(0, 31, 32, 64)
```

### Each row names one account, project and network and what it still needs, and never an amount, address, award or month

The feed reads every payment obligation in state reserved. Its award is
*confirmed* when the contributor's current effective wallet claim on the
award's chain has a wallet authorization, by the same join the dispatcher
uses, and *bound* when it is confirmed and a payout binding is on record for
that claim on the award's network and vault: a signed EVM binding
authorization (vault compared lower-case) or a Solana binding attempt that
did not fail, for an obligation of the same account, network and vault. A
binding in progress needs nothing more from the contributor.

For a reviewed ordinary `automatic-v1` deployment the effective wallet
authorization covers the project only while its contributor permits public
reuse of that exact signed claim. A missing or withdrawn choice leaves an
unbound award waiting for authorization. Once granted, the choice covers
every matching project even before a binding attempt or outbox entry exists. Use the same project, network, chain and vault match as
the payouts page. Compare Solana vaults exactly and EVM vaults without
regard to case. Missing or invalid deployment reviews, bounty vaults and
prizes confer no automatic authorization. An unconfirmed award still needs
a wallet. A confirmed award needs authorization only when neither a binding
nor automatic authorization covers it. Leave covered awards out of the
feed and reminder count without changing their payment state.
Several reserved awards of one account and project are one row, which keeps
the network of the first award read (by project, then numeric account id),
and a missing wallet wins over a missing authorization: nothing can be
authorized without it. Administrators and moderators, closed accounts and,
in production, testnet networks are left out; staging keeps testnets. Each
row also carries the account's login (its Points member login, else the
newest monthly award login for that project, else its newest wallet claim
login, else none) and the project's name (none when the project record is
unavailable). A row's account id that is not a positive safe integer, or a
listed award whose reservation time is not a time, fails the read. The
answer carries no amount, wallet address, award id or month, and the read
writes nothing.

```quint
type Need = NeedsWallet | NeedsAuthorize
type ReservedAward = { actor: int, project: str, network: str, testnet: bool, confirmed: bool, bound: bool, automatic: bool }
type FeedRow = { actor: int, project: str, network: str, needs: Need }
pure def needOf(confirmed: bool): Need = if (confirmed) NeedsAuthorize else NeedsWallet
pure def listedAward(o: ReservedAward, team: List[int], closed: List[int], staging: bool): bool =
  not(team.includes(o.actor)) and not(closed.includes(o.actor)) and (staging or not(o.testnet))
    and not(o.confirmed and (o.bound or o.automatic))
pure def mergedNeed(a: Need, b: Need): Need = if (a == NeedsWallet or b == NeedsWallet) NeedsWallet else NeedsAuthorize
pure def sameRow(r: FeedRow, o: ReservedAward): bool = r.actor == o.actor and r.project == o.project
pure def feedRows(awards: List[ReservedAward], team: List[int], closed: List[int], staging: bool): List[FeedRow] =
  awards.select(o => listedAward(o, team, closed, staging)).foldl(List(), (rows, o) =>
    if (rows.some(r => sameRow(r, o)))
      rows.listMap(r => if (sameRow(r, o)) { ...r, needs: mergedNeed(r.needs, needOf(o.confirmed)) } else r)
    else rows.append({ actor: o.actor, project: o.project, network: o.network, needs: needOf(o.confirmed) }))
pure def lawBoundAwardNotListed(o: ReservedAward, team: List[int], closed: List[int], staging: bool): bool =
  (o.confirmed and o.bound) implies not(listedAward(o, team, closed, staging))
pure def lawAutomaticReviewCoversOnlyConfirmedWallets(o: ReservedAward, team: List[int], closed: List[int], staging: bool): bool =
  o.automatic implies (if (o.confirmed) not(listedAward(o, team, closed, staging))
    else listedAward(o, team, closed, staging) == listedAward({ ...o, automatic: false }, team, closed, staging))
pure def lawTeamAndClosedNotListed(o: ReservedAward, team: List[int], closed: List[int], staging: bool): bool =
  (team.includes(o.actor) or closed.includes(o.actor)) implies feedRows(List(o), team, closed, staging).length() == 0
pure def lawOneRowPerAccountAndProject(awards: List[ReservedAward], team: List[int], closed: List[int], staging: bool): bool =
  val rows = feedRows(awards, team, closed, staging)
  rows.every(r => rows.select(x => x.actor == r.actor and x.project == r.project).length() == 1)
pure def lawMissingWalletWins(awards: List[ReservedAward], team: List[int], closed: List[int], staging: bool): bool =
  feedRows(awards, team, closed, staging).every(r =>
    awards.some(o => sameRow(r, o) and listedAward(o, team, closed, staging) and not(o.confirmed)) implies r.needs == NeedsWallet)
pure val awaiting: ReservedAward = { actor: 1, project: "asi", network: "base-mainnet", testnet: false, confirmed: false, bound: false, automatic: false }
pure val automaticAward: ReservedAward = { ...awaiting, automatic: true, confirmed: true }
pure val oValues = Set(awaiting, { ...awaiting, confirmed: true }, { ...awaiting, confirmed: true, bound: true },
  automaticAward, { ...awaiting, automatic: true },
  { ...awaiting, actor: 2, network: "base-sepolia", testnet: true })
pure val awardsValues = Set(List(), List(awaiting), List({ ...awaiting, confirmed: true }, awaiting),
  List(automaticAward, { ...awaiting, confirmed: true }), List(automaticAward, { ...awaiting, automatic: true }),
  List({ ...awaiting, confirmed: true }, { ...awaiting, confirmed: true, bound: true }, { ...awaiting, actor: 2, testnet: true }))
pure val teamValues = Set(List(), List(2))
pure val closedValues = Set(List(), List(1))
```

## Story: Tell each contributor once that an award waits on them

> As a contributor owed an award that cannot be paid yet, I want to be told
> once that it waits on my own wallet or authorization, so that I can claim
> it; and as the operator, I want to count the awards whose contributor has
> not been reached, so that nobody is owed money without knowing.

### An award still waiting seven days after it was reserved gets one Inbox reminder, emailed only where activity consent holds

Each scheduled payments run, as its last step, which fails alone like the
others ([scheduled payments runs](../operations/paymentRun.md)), reads the
reserved awards this feed lists, one per award rather than one per account
and project. Each that was reserved at least `reminderAfterDays` (seven)
whole days before the run and has no reminder yet gets one `AwardReserved`
notice to its contributor, keyed `award-unclaimed:<award id>`, about its
project, linking to the payouts page. Its detail says only what is still
missing, a payout wallet on the award's chain or the payout authorization,
and asks the contributor to claim the award on the payouts page; it names no
amount, address or month. It is saved only while the award is still
reserved, so an award paid between the read and the write gets none. The
notice key and its recipient make a replay, an overlapping run or every
later run add nothing, so each award is reminded at most once however often
the run goes. Paid awards, bound awards, awards covered by an effective
automatic authorization, and awards for staff or closed accounts never
receive a reminder. One run writes at most `remindersPerRun` (50)
reminders, in the feed's order, and leaves the rest to the next runs. Both
numbers are proposals that wait on the owner.
The Inbox keeps the notice whether or not its contributor has signed in;
email follows the [notice rules](../operations/notifications.md): it is
queued only when the contributor has activity email consent for a verified
address at that moment, so a contributor who never signed in gets no mail.
The notice the ledger writes when an award is reserved stays as it is; the
reminder is that award's second and last notice. A write that fails is
logged and reported as the step's failure, and never stops another step.

```quint
type WaitingAward = { award: ReservedAward, ageDays: int, reminded: bool, signedIn: bool }
pure val reminderAfterDays = 7
pure val remindersPerRun = 50
pure def reminderDue(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  listedAward(waiting.award, team, closed, staging) and waiting.ageDays >= reminderAfterDays and not(waiting.reminded)
pure def lawRemindedAwardNeverRemindedAgain(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  waiting.reminded implies not(reminderDue(waiting, team, closed, staging))
pure def lawNoReminderInTheFirstWeek(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  waiting.ageDays < reminderAfterDays implies not(reminderDue(waiting, team, closed, staging))
pure def lawStaffClosedAndBoundAwardsNeverReminded(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  (team.includes(waiting.award.actor) or closed.includes(waiting.award.actor) or (waiting.award.confirmed and (waiting.award.bound or waiting.award.automatic)))
    implies not(reminderDue(waiting, team, closed, staging))
pure val waitingValues = Set({ award: awaiting, ageDays: 8, reminded: false, signedIn: true },
  { award: awaiting, ageDays: 6, reminded: false, signedIn: true }, { award: awaiting, ageDays: 90, reminded: true, signedIn: false },
  { award: awaiting, ageDays: 30, reminded: false, signedIn: false },
  { award: { ...awaiting, confirmed: true, bound: true }, ageDays: 30, reminded: false, signedIn: true },
  { award: automaticAward, ageDays: 30, reminded: false, signedIn: true },
  { award: { ...awaiting, automatic: true }, ageDays: 7, reminded: false, signedIn: true },
  { award: { ...awaiting, actor: 2, network: "base-sepolia", testnet: true }, ageDays: 7, reminded: false, signedIn: true })
```

### The feed counts the listed awards whose contributor has not been reached and shows when each row was last reminded

The feed's `unnotified` is the number of listed reserved awards whose
contributor has not been reached: the award has no reminder yet, or its
account has never signed in. An account that never signed in has no Points
membership, so it cannot read its Inbox, and it cannot have the verified
address and consent that email needs, so its reminder reaches no one. The
notice the ledger writes when an award is reserved (`payment-reserved:<award
id>`) does not count: contributors who have it are the ones who still do not
know. Once the runs have reminded every due award, only an award reserved
less than seven days ago, or one whose account never signed in, is counted;
`unnotified` reaches 0 only when every listed award's contributor has signed
in and been reminded. A contributor who signs in later is counted as reached
from then on, since the reminder waits in the Inbox. Reaching an account that
never signed in, through GitHub, waits on the owner's decision, and no step
here does it. Each row also carries `remindedAt`, when the newest reminder of
the row's awards was saved (none when none was), and `signedIn`, whether the
account has a Points membership. None of them names an amount, address,
award or month.

```quint
pure def untold(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  listedAward(waiting.award, team, closed, staging) and not(waiting.reminded and waiting.signedIn)
pure def unnotifiedCount(waitingAwards: List[WaitingAward], team: List[int], closed: List[int], staging: bool): int =
  waitingAwards.select(w => untold(w, team, closed, staging)).length()
pure def lawReminderReachesASignedInContributor(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  (reminderDue(waiting, team, closed, staging) and waiting.signedIn)
    implies not(untold({ ...waiting, reminded: true }, team, closed, staging))
pure def lawNeverSignedInStaysUntold(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  (listedAward(waiting.award, team, closed, staging) and not(waiting.signedIn)) implies untold(waiting, team, closed, staging)
pure def lawOnlyARecentOrNeverSignedInAwardStaysUntold(waiting: WaitingAward, team: List[int], closed: List[int], staging: bool): bool =
  val after = if (reminderDue(waiting, team, closed, staging)) { ...waiting, reminded: true } else waiting
  untold(after, team, closed, staging) implies (waiting.ageDays < reminderAfterDays or not(waiting.signedIn))
pure val waitingAwardsValues = Set(List(), List({ award: awaiting, ageDays: 8, reminded: false, signedIn: true }),
  List({ award: automaticAward, ageDays: 8, reminded: false, signedIn: false }),
  List({ award: awaiting, ageDays: 8, reminded: true, signedIn: true }, { award: { ...awaiting, actor: 2 }, ageDays: 1, reminded: false, signedIn: true }),
  List({ award: awaiting, ageDays: 40, reminded: true, signedIn: false }, { award: { ...awaiting, actor: 2 }, ageDays: 9, reminded: true, signedIn: true }))
```
