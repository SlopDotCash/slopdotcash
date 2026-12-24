# Slopbot value request outcomes, retries and source contention

PRD sections 5 and 7 require recoverable assessments of accepted pull
requests, with incomplete evidence, budget and authority blocks kept
retryable instead of scored as zero. PRD section 9 requires the incomplete
ones to stay visible. Source is `workers/slopbot/value-requests.ts`,
`workers/slopbot/value-processing.ts`, `workers/slopbot/value-consumer.ts`
(`consumeValueRequest`, `nextValueRequest`,
`consumePendingValueRequests`), `workers/slopbot/value-source-leases.ts`
and migrations `0050`, `0052`, `0053`, `0103`, `0105`, `0106` and `0115` at
the pinned development revision. The retained `bot_value_request` model
covers the same outcomes. The preserved draft
`formal/drafts/value-group-leases.md` supplied the group lease rules.

This unit owns the durable value request rows of every delivery, their
processing claim, outcome, retry time, blocked attempt and transient retry
counts, the fixed reason of a retry or incomplete source, first source gap,
and the source group leases of running claims. The
[webhook](./webhookDelivery.md) records each request with its immutable
source. The [value inference](./valueInference.md) unit owns provider
attempts, retained results and publication for one inference key.
The [incomplete-assessment queue](./assessmentInbox.md) reads these rows.

## Story: Claim each due request alone for its pull request

### A ten-minute claim needs a due row and no other live claim on the same pull request

Each five-minute run claims due requests until none remain, sixty have
been claimed or four minutes have passed, and sends each claim to the
[job queue](./jobQueue.md) as its own value job; the queue runs every job in
its own invocation, which gathers and records that one claim's outcome
(operator decision, 2 December 2026). A run therefore never waits on a
provider, and a job that fails or is cut off leaves only its own claim
running until the lease ends, when the request is due again. With a
ten-minute lease and a five-minute run, at most one hundred and twenty
claims are live at once (operator decision, 6 December 2026: about 12,500
pull requests waited while most installations kept more than half of their
GitHub allowance unused, so the run size, not the allowance, held the
queue). The spend cap needs no lower count: every model call first reserves
its maximum against the monthly budget in one conditional write
(`valueInference`), so concurrent jobs cannot reserve past it. A run reads
the due requests once, in five reads: the oldest new requests of merged
pull requests and the oldest new requests of any kind, both by arrival, the
waiting requests whose retry time came first and the expired claims by
lease end, each through its own order and at most twice the run's limit,
then one indexed read of the claim state of just the pull requests those
requests belong to, which tells live claims, pull requests already started,
backing off or parked. It claims down that list, one request per pull
request, skipping a request whose claim is refused, and skipping with a
logged `value_request_unreadable` event a request whose stored rows are not
a state of this model, so one bad row never ends a run (operator decision,
6 December 2026: eight waiting rows that carried a retry count under an
incomplete-source outcome, written on 4 December, reached the head of the
due list and failed every run from about 07:30 to 09:40 UTC on 6 December). When a full read of one
order leaves fewer requests that can be claimed than the run's limit,
because the others are held back or their pull request holds a live claim,
the run reads on in that order from the last request it read, with the
claim state of the pull requests it has not seen yet, until it has the run's
limit of requests that can be claimed, the order ends or the run's four
minutes have passed. Every such read starts after the last request of the
one before, so it ends. Each order is read through an index that starts the next read at that
request, so a further read costs about the requests it returns (operator
decision, 12 December 2026: arrival time had no index, so every read of new
requests scanned and sorted all requests, and one run on 12 December that
read about 150 pages cost 47 million rows in one minute). Held requests at the head of an order therefore
never hide the requests behind them that can be claimed. It never reads per
claim, and no read scans the requests once per row (operator decision,
2 December 2026: on 2 December one read took 1.3 seconds over 1.1 million
rows, and reading again for every claim overloaded the database for every
other caller; checking the live claims once per row then cost 4 seconds
and 4.5 million rows a read with twenty claims live; operator decision, 4 December 2026: a due read that checked
each new request's pull request and each held pull request inside the scan
overloaded the database on its first production run, while on the same
data the four reads and one claim read 215,682 rows where the two earlier
reads and the same claim read 463,076). A request names the
installation, the permanent repository ID, the
repository owner and name as received, and the pull request number.
A new request, a waiting request whose retry time has come and a running
request whose claim expired are due. A completed request is never claimed
again. A parked request has no retry time and is not due. A new or waiting
request is held back while another request of the same repository ID and
pull request number waits for a retry time still to come, and a new request
also while one of them is parked: it takes the pull request's wait instead
of jumping the queue, and the request that holds it settles it when that
request is claimed and records an outcome. An expired claim is never held
back, so it is claimed again or ends as exhausted attempts. Operator
decision, 4 December 2026: on 4 December production held 3,230 never-claimed
elizaOS/eliza deliveries, the oldest received 28 November, and a new webhook
delivery for a pull request already backing off was claimed at once as a
fresh request. Two deliveries
of the same repository ID and pull request number never hold live claims
at once, even under different installations or names. Every claim gets a
fresh token and a ten-minute lease, and clears the earlier outcome.

```quint
import repositoryScope as RS from "./repositoryScope"
import installation as I from "./installation"
type PrKey = { installation: int, repository: int, owner: str, repo: str, pull: int }
type Outcome = NoOutcome | Published | Current | StillOpen | Historical | Missing | AttemptsExhausted
  | SourceIncomplete | AuthorityWait | Parked | BudgetWait | Retry
type ProcState = Unread | Running | Waiting | Completed
type Delivery = { id: int, key: PrKey, receivedAt: int, state: ProcState, token: int, claimedAt: int,
  leaseUntil: int, code: Outcome, retryAt: int, attempts: int, incompleteSince: int, updatedAt: int, claims: int,
  retries: int }
type GroupLease = { token: int, sources: Set[int] }
type ParkedTarget = { repository: int, owner: str, repo: str }
type ParkedCheck = { target: ParkedTarget, checkedAt: int }
type ValueRequests = { now: int, lastToken: int, deliveries: List[Delivery], groups: List[GroupLease],
  install: I::Installation, runStartedAt: int, runClaims: int, parkedChecks: List[ParkedCheck] }
pure val leaseSeconds = 600
pure val apiStart = 1793491200
pure val runRequests = 60
pure val runSeconds = 240
pure val runInterval = 300
pure val initial: ValueRequests = { now: 1793491300, lastToken: 0, deliveries: List(), groups: List(),
  install: I::initial, runStartedAt: 0, runClaims: 0, parkedChecks: List() }
pure val noDelivery: Delivery = { id: 0, key: { installation: 0, repository: 0, owner: "", repo: "", pull: 0 },
  receivedAt: 0, state: Unread, token: 0, claimedAt: 0, leaseUntil: 0, code: NoOutcome, retryAt: 0,
  attempts: 0, incompleteSince: 0, updatedAt: 0, claims: 0, retries: 0 }
pure def deliveryOf(v: ValueRequests, deliveryId: int): Delivery =
  v.deliveries.select(d => d.id == deliveryId).nthOr(0, noDelivery)
pure def samePull(a: PrKey, b: PrKey): bool = a.repository == b.repository and a.pull == b.pull
pure def validKey(k: PrKey): bool =
  k.installation > 0 and k.repository > 0 and k.pull > 0 and k.owner != "" and k.repo != ""
pure def liveClaim(d: Delivery, now: int): bool = d.state == Running and d.leaseUntil > now
pure def canElapse(v: ValueRequests, seconds: int): bool = seconds > 0
pure def elapse(v: ValueRequests, seconds: int): ValueRequests = { ...v, now: v.now + seconds }
pure def canApplyInstallation(v: ValueRequests, e: I::InstallEvent): bool = I::canDeliver(v.install, e)
pure def applyInstallation(v: ValueRequests, e: I::InstallEvent): ValueRequests = { ...v, install: I::deliver(v.install, e) }
pure def canStartRun(v: ValueRequests): bool = v.runStartedAt == 0 or v.now >= v.runStartedAt + runInterval
pure def startRun(v: ValueRequests): ValueRequests = { ...v, runStartedAt: v.now, runClaims: 0 }
pure def runOpen(v: ValueRequests): bool =
  v.runStartedAt > 0 and v.runClaims < runRequests and v.now < v.runStartedAt + runSeconds
pure def canRecord(v: ValueRequests, deliveryId: int, key: PrKey): bool =
  deliveryId > 0 and deliveryOf(v, deliveryId).id == 0 and validKey(key)
pure def record(v: ValueRequests, deliveryId: int, key: PrKey): ValueRequests =
  { ...v, deliveries: v.deliveries.append({ ...noDelivery, id: deliveryId, key: key, receivedAt: v.now }) }
pure def due(d: Delivery, now: int): bool =
  d.state == Unread or (d.state == Running and d.leaseUntil <= now)
    or (d.state == Waiting and d.retryAt > 0 and d.retryAt <= now)
pure def heldBack(v: ValueRequests, d: Delivery): bool =
  (d.state == Unread or d.state == Waiting) and v.deliveries.some(o => o.id != d.id and samePull(o.key, d.key)
    and o.state == Waiting and (o.retryAt > v.now or (d.state == Unread and o.code == Parked and o.retryAt == 0)))
pure def dueIn(v: ValueRequests, d: Delivery): bool = due(d, v.now) and not(heldBack(v, d))
pure def canClaim(v: ValueRequests, deliveryId: int): bool =
  val d = deliveryOf(v, deliveryId)
  d.id > 0 and dueIn(v, d) and d.claims < claimLimit and runOpen(v)
    and v.deliveries.every(o => o.id == d.id or not(samePull(o.key, d.key)) or not(liveClaim(o, v.now)))
pure def claim(v: ValueRequests, deliveryId: int): ValueRequests =
  val token = v.lastToken + 1
  { ...v, lastToken: token, runClaims: v.runClaims + 1, deliveries: v.deliveries.listMap(d => if (d.id == deliveryId)
    { ...d, state: Running, token: token, claimedAt: v.now, leaseUntil: v.now + leaseSeconds,
      code: NoOutcome, retryAt: 0, updatedAt: v.now, claims: d.claims + 1 } else d) }
pure def lawExpiredClaimNeverHeld(v: ValueRequests, deliveryId: int): bool =
  deliveryOf(v, deliveryId).state == Running implies not(heldBack(v, deliveryOf(v, deliveryId)))
pure def lawHeldRequestIsNotClaimed(v: ValueRequests, deliveryId: int): bool =
  heldBack(v, deliveryOf(v, deliveryId)) implies not(canClaim(v, deliveryId))
```

### A request claimed three times without an outcome ends as exhausted attempts

Every claim counts once until the request records an outcome, which
resets the count. A claim that never records one, because the run that
held it crashed or ran out of time, leaves the request running until its
lease expires and it is due again. A due request that has already been
claimed three times without an outcome is not claimed again: it ends with
the final exhausted-attempts outcome, which starts its source gap so that
the pull request appears in the maintainer's Inbox, and settles its
unread and waiting siblings the same way an outcome would. Ending it costs
no run claim and no provider call. Operator decision, 2 December 2026.

```quint
pure val claimLimit = 3
pure def unfinished(d: Delivery, now: int): bool =
  d.state == Running and d.leaseUntil <= now and d.claims >= claimLimit
pure def canAbandon(v: ValueRequests, deliveryId: int): bool =
  val d = deliveryOf(v, deliveryId)
  d.id > 0 and unfinished(d, v.now)
pure def abandon(v: ValueRequests, deliveryId: int): ValueRequests =
  val owner = deliveryOf(v, deliveryId)
  val attempts = pullAttempts(v, owner.key)
  val retries = pullRetries(v, owner.key)
  { ...v, deliveries: v.deliveries.listMap(d => settleDelivery(d, owner, AttemptsExhausted, v.now, attempts, retries)),
    groups: v.groups.select(g => g.token != owner.token) }
pure def lawAbandonOnlyAfterLimit(v: ValueRequests, deliveryId: int): bool =
  canAbandon(v, deliveryId) implies not(canClaim(v, deliveryId))
```

### Every other claim of a run goes to the oldest never-started request

A run first claims again every expired claim it can, oldest lease end
first, so a claim whose job never recorded an outcome is claimed again, or
ends as exhausted attempts, within one lease of expiring instead of waiting
behind every due retry (operator decision, 4 December 2026: on 4 December
1,209 requests sat running with expired leases, the oldest since
24 November, because the oldest due requests then were retries due since
24 November). Expired claims are few: at most one hundred and twenty claims are live at
once, and the claim limit ends one after three claims. After them a run
picks its next request by how many it has claimed so far. The first,
third, fifth and every later odd-numbered claim takes the oldest due
request of a pull request that has no claimed or settled request yet, by
arrival time with [merged pull requests first](#merged-pull-requests-are-the-first-never-started-requests-of-a-run),
when one can be claimed; otherwise it takes the oldest due
request of any kind. A new delivery for a pull request that was claimed
before is not never-started. Every other
claim takes the oldest due request of any kind: a waiting request by its
retry time, an expired claim by its lease end and a new request by its
arrival. Requests that keep coming due again after a blocked or transient
outcome therefore never hold more than half of a run while never-started
work is waiting, and still get the other half. The pull request guard of the
claim rule applies to both picks. Operator decision, 2 December 2026: on
2 December production held 36,419 never-started requests behind 19,740
waiting requests whose retry time had passed, and a blocked request that
was claimed again published about one time in twelve.

```quint
type Pick = PickExpired | PickFresh | PickOldest
pure def freshFirst(runClaims: int): bool = runClaims % 2 == 0
pure def neverStarted(v: ValueRequests, d: Delivery): bool =
  d.state == Unread and v.deliveries.every(o => not(samePull(o.key, d.key)) or o.state == Unread)
pure def pickFor(expiredDue: bool, runClaims: int): Pick =
  if (expiredDue) PickExpired else if (freshFirst(runClaims)) PickFresh else PickOldest
pure def lawFreshEveryOtherClaim(runClaims: int): bool =
  runClaims >= 0 implies (freshFirst(runClaims) or freshFirst(runClaims + 1))
pure def lawExpiredClaimsGoFirst(runClaims: int): bool = pickFor(true, runClaims) == PickExpired
pure def lawNeverStartedHasNoStartedSibling(v: ValueRequests, deliveryId: int): bool =
  neverStarted(v, deliveryOf(v, deliveryId)) implies
    v.deliveries.every(o => not(samePull(o.key, deliveryOf(v, deliveryId).key)) or o.state == Unread)
```

### Merged pull requests are the first never-started requests of a run

A claim that goes to a never-started request takes one of a merged pull
request first, oldest arrival first, and only when no merged one can be
claimed the oldest never-started request of any other pull request. A pull
request counts as merged when the payload of one of its deliveries says it
is, and is listed under the first such delivery until one of its requests
is claimed or settled; a pull request that already has a claimed or settled
request is never listed. The list only orders claims: a pull request missing
from it is claimed by arrival like every other. The other half of a run
still takes the oldest due request of any kind, whether its pull request
merged or not, so a request of a pull request closed without a merge moves
up as older work is done and is never passed over for good. Which requests
are due, their outcomes and their retry times do not change, and neither do
the size of a run, the share of a run that goes to requests due again, nor
the twenty claims an installation gets first. Operator decision, 21 December
2026: on 21 December 25,810 pull requests had never been started, 22,050 of
them closed without a merge, 16,997 of those in one repository closed in
bulk, and 3,758 merged ones waited behind them by arrival, so work merged in
December could be paid the minimum because its size was read too late.

```quint
pure def listsMerged(merged: bool, started: bool): bool = merged and not(started)
pure def freshBefore(merged: bool, arrivedAt: int, otherMerged: bool, otherArrivedAt: int): bool =
  if (merged != otherMerged) merged else arrivedAt < otherArrivedAt
pure def lawMergedGoesBeforeUnmerged(arrivedAt: int, otherArrivedAt: int): bool =
  freshBefore(true, arrivedAt, false, otherArrivedAt) and not(freshBefore(false, otherArrivedAt, true, arrivedAt))
pure def lawArrivalDecidesAmongEquals(merged: bool, arrivedAt: int, otherArrivedAt: int): bool =
  freshBefore(merged, arrivedAt, merged, otherArrivedAt) == (arrivedAt < otherArrivedAt)
pure def lawStartedPullIsNeverListed(merged: bool): bool = not(listsMerged(merged, true))
pure def lawEveryOtherClaimIgnoresMerge(runClaims: int): bool =
  runClaims >= 0 implies (pickFor(false, runClaims) == PickOldest or pickFor(false, runClaims + 1) == PickOldest)
```

### A run claims for an installation only within its remaining GitHub allowance

Every value job reads GitHub with the token of the installation its request
names, and GitHub counts those reads against that installation's hourly
allowance, which Slopbot's reviews and label checks share. Before it claims,
a run asks GitHub once per installation in its due list for the allowance
that is left, a read GitHub does not count, and keeps the answer with its
time. It claims for an installation at most the requests that fit above a
reserve of 1,000 requests, counting 100 requests a claim, on both the REST
and the GraphQL allowance. An installation with no room is paused until the
exhausted allowance resets, and a job that GitHub refuses for the rate limit
pauses its installation the same way, to the reset time GitHub names; a
pause lasts at least a minute and at most sixty-five minutes. While an
installation is paused, a run leaves its new and waiting requests out of the
due reads, so they neither take a claim nor hide the other installations'
due requests behind them. An expired claim stays in the reads and is skipped
inside the run. An allowance that cannot be read limits nothing: the job's
own refusal then pauses the installation. So that one installation's backlog
cannot take a whole run, a run first gives each installation at most twenty
claims and hands out what is left only when no other request can be picked.
None of this changes which requests are due, their outcomes or their retry
times; it only decides which due requests a run leaves for a later run.
Operator decision, 5 December 2026: on 5 December 4,347 pull requests
waited on a rate limit, and between 12:00 and 23:00 UTC three installations
had about 4,400 deliveries refused for it while 107 of their pull requests
were assessed, because a run kept claiming for an installation whose
allowance was already spent.

```quint
pure val allowanceReserve = 1000
pure val claimCost = 100
pure val installationShare = 20
pure val pauseFloorSeconds = 60
pure val pauseCeilSeconds = 3900
pure def claimsWithin(remaining: int): int =
  if (remaining <= allowanceReserve) 0 else (remaining - allowanceReserve) / claimCost
pure def claimsAllowed(core: int, graphql: int): int =
  if (claimsWithin(core) < claimsWithin(graphql)) claimsWithin(core) else claimsWithin(graphql)
pure def pauseUntil(now: int, resetAt: int): int =
  if (resetAt < now + pauseFloorSeconds) now + pauseFloorSeconds
  else if (resetAt > now + pauseCeilSeconds) now + pauseCeilSeconds else resetAt
pure def lawReserveIsNeverClaimed(core: int, graphql: int): bool =
  (core <= allowanceReserve or graphql <= allowanceReserve) implies claimsAllowed(core, graphql) == 0
pure def lawClaimsFitTheAllowance(core: int, graphql: int): bool =
  claimsAllowed(core, graphql) > 0 implies
    (claimsAllowed(core, graphql) * claimCost <= core - allowanceReserve
      and claimsAllowed(core, graphql) * claimCost <= graphql - allowanceReserve)
pure def lawPauseIsBounded(now: int, resetAt: int): bool =
  pauseUntil(now, resetAt) >= now + pauseFloorSeconds and pauseUntil(now, resetAt) <= now + pauseCeilSeconds
```

### A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged

Every REST read a value job sends to GitHub for its installation carries the
validators of the answer last stored for the same installation, path and
accept type. The date GitHub gave is used only for answers whose content is
fixed by a commit or a merged pull request (a commit, a git object, a
comparison of two commits, a pull request with its files and commits, and a
file read at a commit); every other answer is asked by its tag, because its
date need not move when it changes. GitHub does
not count an "unchanged" answer against the installation's hourly allowance.
When GitHub answers "unchanged" to the date, or to a tag equal to the stored
one, the job reads the stored answer. Any other "unchanged" answer is asked
again without validators, so a tag from an earlier token is never trusted. A
full answer that carries a validator and is at most 1 MiB replaces the
stored one; a larger answer or one without a validator is read and not
stored. Every other answer, refusals and rate limits included, reaches the
job as GitHub sent it. Nothing stored is read without GitHub's confirmation
in the same read, and a store that cannot be read or written leaves the read
as it is today. A stored answer is deleted fourteen days after it was
stored. Reads of the token, the allowance, the app itself and the
installation's repository list are never stored, and a job stops using the
store after 400 store operations. Operator
decision, 10 December 2026: on 9 to 10 December the SlopDotCash installation
spent about 190,000 GitHub requests in a day while 112 of its pull requests
were assessed, because every request, retry and group member read the same
unchanged evidence again; GitHub answered "unchanged" to these reads without
counting them.

```quint
pure val storedLimitBytes = 1048576
pure val keptDays = 14
pure def storable(status: int, bytes: int, validated: bool): bool =
  status == 200 and validated and bytes <= storedLimitBytes
pure def servesStored(status: int, byDate: bool, sameTag: bool): bool =
  status == 304 and (byDate or sameTag)
pure def lawStoredOnlyOnConfirmation(status: int, byDate: bool, sameTag: bool): bool =
  servesStored(status, byDate, sameTag) implies status == 304
pure def lawForeignTagIsAskedAgain(byDate: bool, sameTag: bool): bool =
  (not(byDate) and not(sameTag)) implies not(servesStored(304, byDate, sameTag))
pure def lawLargeAnswersAreNotStored(bytes: int, validated: bool): bool =
  bytes > storedLimitBytes implies not(storable(200, bytes, validated))
pure def lawUnvalidatedAnswersAreNotStored(bytes: int): bool =
  not(storable(200, bytes, false))
pure def asksByDate(contentPinned: bool, hasDate: bool): bool =
  contentPinned and hasDate
pure def lawUnpinnedAnswersAreAskedByTag(hasDate: bool): bool =
  not(asksByDate(false, hasDate))
```

## Story: Decide one fixed outcome from current evidence

### The outcome follows the consumer's checks in order

Each claim reads the live registry, the installation, the value
settings, GitHub through the installation and the durable assessment
history, in that order. A thrown failure is a transient retry. A paused,
retired or unregistered project parks the request. An inactive
installation throws and so retries. Missing or invalid settings, producer
revision or provider keys wait as a budget block; the settings include the
consumer's start (`valueStart`), an exact time never before 1 November 2026
UTC, which alerts-only mode sets to that date (`valueSettings` in
`value-settings.ts`). A repository that GitHub no
longer identifies by the registered ID waits for authority. A pull request
GitHub reports as absent from a repository the installation still reads is
missing. An unreadable pull request is incomplete. An open pull request
stays open. An invalid close time is incomplete. Work accepted before the
configured start is historical and belongs to the
[subscription import](./historicalImport.md), whose cutoff is the same
start (`subscriptionCutoff`). An incomplete source or group is then
incomplete. The claim then leases
the whole source group below; a group it does not hold is a transient
retry. A reusable current assessment is current. The
[inference admission](./valueInference.md) then decides between exhausted
attempts, pending attempts, a budget block and a call. A provider failure
is a transient retry. Authority lost before the call or publication waits
for authority. Outcomes are fixed codes, never model output or exception
text.

The registry observation, the installation and the group lease are this
unit's own typed state or the typed registry record. The GitHub reads,
the group collection, the admission decision and the publication result
are facts other units own, recorded in one `Observation` per claim. Their
binding to the [inference](./valueInference.md) machine is a composition
obligation: `admission` must be `valueInference.admission` for the key and
`Published` must coincide with that machine's `publish` under the same
fence. Until that composition exists, the Quint here proves the order of
the checks, not the truth of those facts.

```quint
type PullRead = PullMissing | PullUnreadable | PullOpen | PullClosed
type Admission = AdmitEligible | AdmitRetained | AdmitBudget | AdmitPending | AdmitExhausted
type Observation = { threw: bool, registry: RS::RegistryObservation, configured: bool, repositoryMatches: bool,
  valueStart: int, pull: PullRead, occurredAt: int, evidenceComplete: bool, groupComplete: bool, sources: Set[int],
  alreadyCurrent: bool, admission: Admission, providerResult: bool, authorityHeld: bool }
pure def decide(o: Observation, installed: bool, leased: bool): Outcome =
  if (o.threw) Retry
  else if (not(RS::mayAssessValue(RS::slopbotScope(o.registry)))) Parked
  else if (not(installed)) Retry
  else if (not(o.configured) or o.valueStart < apiStart) BudgetWait
  else if (not(o.repositoryMatches)) AuthorityWait
  else if (o.pull == PullMissing) Missing
  else if (o.pull == PullUnreadable) SourceIncomplete
  else if (o.pull == PullOpen) StillOpen
  else if (o.occurredAt <= 0) SourceIncomplete
  else if (o.occurredAt < o.valueStart) Historical
  else if (not(o.evidenceComplete) or not(o.groupComplete)) SourceIncomplete
  else if (not(leased)) Retry
  else if (o.alreadyCurrent) Current
  else if (o.admission == AdmitExhausted) AttemptsExhausted
  else if (o.admission == AdmitPending) Retry
  else if (o.admission == AdmitBudget) BudgetWait
  else if (o.admission == AdmitEligible and not(o.providerResult)) Retry
  else if (not(o.authorityHeld)) AuthorityWait
  else Published
pure def outcomeFor(v: ValueRequests, token: int, o: Observation): Outcome =
  decide(o, I::active(v.install), mayUseGroup(v, token, o.sources))
pure def terminal(code: Outcome): bool =
  code == Published or code == Current or code == StillOpen or code == Historical
    or code == Missing or code == AttemptsExhausted
pure def outcomesOf(rows: List[Delivery]): List[Outcome] = rows.listMap(d => d.code)
pure def resolving(code: Outcome): bool = terminal(code) and code != AttemptsExhausted
pure def blocked(code: Outcome): bool =
  code == SourceIncomplete or code == AuthorityWait or code == BudgetWait
pure def lawPausedNeverAssesses(o: Observation, installed: bool, leased: bool): bool =
  not(RS::mayAssessValue(RS::slopbotScope(o.registry))) implies
    (decide(o, installed, leased) == Parked or decide(o, installed, leased) == Retry)
pure def lawInactiveInstallationOnlyParksOrRetries(v: ValueRequests, token: int, o: Observation): bool =
  not(I::active(v.install)) implies (outcomeFor(v, token, o) == Retry or outcomeFor(v, token, o) == Parked)
pure def lawUnleasedGroupNeverScores(v: ValueRequests, token: int, o: Observation): bool =
  not(mayUseGroup(v, token, o.sources)) implies
    (outcomeFor(v, token, o) != Published and outcomeFor(v, token, o) != Current
      and outcomeFor(v, token, o) != AttemptsExhausted)
pure def lawPreStartWorkIsHistorical(o: Observation, installed: bool, leased: bool): bool =
  decide(o, installed, leased) == Historical implies
    o.occurredAt > 0 and o.occurredAt < o.valueStart and o.valueStart >= apiStart
pure def lawIncompleteIsNeverAScore(o: Observation, installed: bool, leased: bool): bool =
  (not(o.evidenceComplete) or not(o.groupComplete)) implies
    (decide(o, installed, leased) != Published and decide(o, installed, leased) != Current)
```

### Blocked and transient outcomes back off per pull request, final ones stop

A final outcome completes the request with no retry time. A parked request
waits with no retry time. A blocked outcome counts one attempt for the pull
request, starting from the highest attempt count any of its requests
carries: the claimed delivery and every delivery it settles carry the new
count. It waits one hour doubled per earlier attempt, and its second
blocked attempt as an incomplete source ends it, so a source that keeps failing the
same way stops taking claims from the rest of the queue (operator decision,
3 December 2026). A transient retry does not count as an attempt; it counts
one retry for the pull request, from the highest retry count any of its
requests carries, and waits one hour doubled per earlier retry, two, four
and eight hours, then one day from the fifth retry on. Any other outcome
sets the retry count back to none. A pull request does not wait for good:
its second blocked attempt as an incomplete source, and its eighth transient
retry in a row, end the request with the final exhausted-attempts outcome
instead of another wait. It keeps the provisional credit an unassessed pull
request has, stays in the maintainer's Inbox through its source gap, keeps
the reason code of the outcome that ended it, and is assessed again only
when a new delivery for the pull request arrives or the operator makes it
due after a rule change. A wait for authority or for the budget never ends
this way. Operator decision, 6 December 2026: on 6 December 5,310 pull
requests waited as incomplete sources and 6,741 as retries, about four in
ten claims went to a pull request that had failed the same way before, and
a source blocked five times came back every week for good. Operator decision, 11 December 2026: the limit was lowered from five blocked attempts to two, because on 11 December about eight in ten claims went to a pull request that was blocked again for the same reason (a group too large, a member whose evidence cannot be read, a carrier too large), each tried five times, while 11,169 requests had never been started. Operator decision, 4 December 2026: on
4 December 17,102 requests waited as transient retries, 16,713 of them due,
and a retry that waited only one hour came back every hour and took half of
every run; elizaOS/eliza published 1 to 9 pull requests an hour.
The first incomplete outcome records when the source gap started, and so
does an exhausted-attempts end, which is final yet not an assessment, so
that the pull request enters the maintainer's Inbox when its paid attempts
run out (`value-processing.ts` lines 199-211, development `6dc34ed89`,
#3172). Later non-resolving outcomes keep it. Only an accepted final outcome
other than exhausted attempts clears it. The outcome also settles every unread,
waiting or expired running delivery for the identical installation,
repository ID, owner, name and pull request received by the claim time,
without counting an attempt of their own, so a crashed earlier claim of the
same pull request does not stay running. Completion needs the current claim and an unexpired lease.
The store reads its clock when it records the outcome, after the consumer
has reached it, so an outcome reached at or after the lease expiry is
refused: another claim may already own the pull request by then. Retry and
update times come from that same clock.

```quint
pure val weekSeconds = 604800
pure val daySeconds = 86400
pure def backoff(attempts: int): int =
  if (attempts <= 0) 3600 else if (attempts == 1) 7200 else if (attempts == 2) 14400
  else if (attempts == 3) 28800 else weekSeconds
pure def retryWait(retries: int): int =
  if (retries <= 0) 3600 else if (retries == 1) 7200 else if (retries == 2) 14400
  else if (retries == 3) 28800 else daySeconds
pure def counted(attempts: int, code: Outcome): int = attempts + (if (blocked(code)) 1 else 0)
pure def countedRetries(retries: int, code: Outcome): int = if (code == Retry) retries + 1 else 0
pure val blockedLimit = 2
pure val retryLimit = 8
pure def ended(code: Outcome, attempts: int, retries: int): Outcome =
  if (code == SourceIncomplete and counted(attempts, code) >= blockedLimit) AttemptsExhausted
  else if (code == Retry and countedRetries(retries, code) >= retryLimit) AttemptsExhausted
  else code
pure def retryTime(code: Outcome, attempts: int, retries: int, now: int): int =
  if (terminal(code) or code == Parked) 0
  else if (code == Retry) now + retryWait(retries) else now + backoff(attempts)
pure def gapSince(prior: int, code: Outcome, now: int): int =
  if (resolving(code)) 0 else if (prior > 0) prior else if (code == SourceIncomplete or code == AttemptsExhausted) now else 0
pure def settles(d: Delivery, owner: Delivery, now: int): bool =
  d.key == owner.key and d.receivedAt <= owner.claimedAt
    and (d.state == Unread or d.state == Waiting or (d.state == Running and d.leaseUntil <= now))
pure def settleDelivery(d: Delivery, owner: Delivery, code: Outcome, now: int, attempts: int, retries: int): Delivery =
  val finalCode = ended(code, attempts, retries)
  if (d.id == owner.id or settles(d, owner, now))
    { ...d, state: if (terminal(finalCode)) Completed else Waiting, code: finalCode, leaseUntil: 0,
      retryAt: retryTime(finalCode, attempts, retries, now), attempts: counted(attempts, code),
      retries: countedRetries(retries, finalCode),
      incompleteSince: gapSince(d.incompleteSince, finalCode, now), updatedAt: now, claims: 0 }
  else d
pure def canFinish(v: ValueRequests, deliveryId: int, token: int, observation: Observation): bool =
  val d = deliveryOf(v, deliveryId)
  d.id > 0 and liveClaim(d, v.now) and token > 0 and d.token == token
pure def finish(v: ValueRequests, deliveryId: int, token: int, observation: Observation): ValueRequests =
  val owner = deliveryOf(v, deliveryId)
  val code = outcomeFor(v, token, observation)
  val attempts = pullAttempts(v, owner.key)
  val retries = pullRetries(v, owner.key)
  { ...v, deliveries: v.deliveries.listMap(d => settleDelivery(d, owner, code, v.now, attempts, retries)),
    groups: v.groups.select(g => g.token != token) }
pure def lawBackoffIsBounded(attempts: int): bool = backoff(attempts) >= 3600 and backoff(attempts) <= weekSeconds
pure def lawRetryBackoffIsBounded(retries: int): bool = retryWait(retries) >= 3600 and retryWait(retries) <= daySeconds
pure def lawFirstRetryWaitsOneHour(attempts: int, now: int): bool = retryTime(Retry, attempts, 0, now) == now + 3600
pure def lawFinishAtOrAfterExpiryRefused(v: ValueRequests, deliveryId: int, token: int, observation: Observation): bool =
  v.now >= deliveryOf(v, deliveryId).leaseUntil implies not(canFinish(v, deliveryId, token, observation))
pure def lawOtherOutcomesClearRetries(retries: int, code: Outcome): bool = code != Retry implies countedRetries(retries, code) == 0
pure def lawRepeatedFailureEnds(attempts: int, retries: int): bool =
  (attempts >= blockedLimit - 1 implies terminal(ended(SourceIncomplete, attempts, retries)))
    and (retries >= retryLimit - 1 implies terminal(ended(Retry, attempts, retries)))
pure def lawOnlyRepeatedFailureEndsEarly(code: Outcome, attempts: int, retries: int): bool =
  ended(code, attempts, retries) != code implies
    ((code == SourceIncomplete and attempts >= blockedLimit - 1) or (code == Retry and retries >= retryLimit - 1))
pure def lawConfigurationWaitsNeverEnd(attempts: int, retries: int): bool =
  ended(AuthorityWait, attempts, retries) == AuthorityWait and ended(BudgetWait, attempts, retries) == BudgetWait
```

### A retry or incomplete source keeps one fixed reason code

A request that waits as a transient retry or an incomplete source also
records why, as one fixed code, so the operator can see what holds the
queue without reading logs. A thrown failure records `threw:` and the
failure's class name, or `threw:unknown` when it has none that is a plain
name. Otherwise a retry records `installation-inactive`, `group-held`,
`inference-pending` or `provider-failed`, in the order of the checks above.
An incomplete source records `pull-unreadable`, `close-time-invalid`,
`evidence`, `work-unit`, or `group:` and the reason the group collection
gave (such as `group:carrier-too-large`). Every delivery the outcome settles
records the same code, and any other outcome, and every claim, clears it;
a request ended as exhausted by its repeated incomplete source or retry
keeps that outcome's code.
The code is never message, model or limitation text. Once, when this rule
shipped, every claim left running past its lease became a due retry at its
old lease end with one retry counted and the code `claim-expired`. Operator decision,
4 December 2026: on 4 December 21,103 requests waited as incomplete sources
and 17,102 as retries, and why was only in the Worker log.

```quint
pure def reasonOf(o: Observation, installed: bool, leased: bool, detail: str): str =
  val code = decide(o, installed, leased)
  if (code == Retry)
    (if (o.threw) detail else if (not(installed)) "installation-inactive" else if (not(leased)) "group-held"
      else if (o.admission == AdmitPending) "inference-pending" else "provider-failed")
  else if (code == SourceIncomplete)
    (if (o.pull == PullUnreadable) "pull-unreadable" else if (o.occurredAt <= 0) "close-time-invalid" else detail)
  else ""
pure def lawReasonOnlyWhileRetryingOrIncomplete(o: Observation, installed: bool, leased: bool, detail: str): bool =
  (decide(o, installed, leased) != Retry and decide(o, installed, leased) != SourceIncomplete) implies
    reasonOf(o, installed, leased, detail) == ""
pure val detailValues = Set("", "threw:GitHubFailure", "evidence", "group:carrier-too-large")
```

### A parked request resumes when its repository is active again, checked in rotation

Each run checks up to 20 parked repositories, each named by its permanent
ID and the owner and name its requests were received under. A repository
never checked comes first, then the one checked longest ago. The check
reads the live registry. An active repository gives every parked request
under that name a retry time of now. An inactive one keeps them parked and
moves to the back of the rotation. A failed read resumes nothing and also
moves the repository to the back, so a repository whose read keeps failing
never holds back the others.
A repository checked in the last hour is skipped until the hour has
passed, so the rotation reads the database a few times an hour rather than
every run (operator decision, 17 December 2026).

```quint
pure def targetOf(d: Delivery): ParkedTarget = { repository: d.key.repository, owner: d.key.owner, repo: d.key.repo }
pure def parked(d: Delivery): bool = d.state == Waiting and d.code == Parked and d.retryAt == 0
pure def lastChecked(v: ValueRequests, t: ParkedTarget): int =
  v.parkedChecks.select(c => c.target == t).nthOr(0, { target: t, checkedAt: 0 }).checkedAt
pure def nextInRotation(v: ValueRequests, t: ParkedTarget): bool =
  v.deliveries.some(d => parked(d) and targetOf(d) == t)
    and v.deliveries.every(d => not(parked(d)) or lastChecked(v, targetOf(d)) >= lastChecked(v, t))
pure def checkedNow(v: ValueRequests, target: ParkedTarget): List[ParkedCheck] =
  v.parkedChecks.select(c => c.target != target).append({ target: target, checkedAt: v.now })
pure def canCheckParked(v: ValueRequests, target: ParkedTarget, registry: RS::RegistryObservation): bool =
  target.repository > 0 and nextInRotation(v, target)
pure def checkParked(v: ValueRequests, target: ParkedTarget, registry: RS::RegistryObservation): ValueRequests =
  val active = RS::mayAssessValue(RS::slopbotScope(registry)) and registry.observedId == target.repository
  { ...v, parkedChecks: checkedNow(v, target), deliveries: v.deliveries.listMap(d =>
    if (active and parked(d) and targetOf(d) == target) { ...d, retryAt: v.now, updatedAt: v.now } else d) }
pure def canDeferParked(v: ValueRequests, target: ParkedTarget): bool =
  target.repository > 0 and nextInRotation(v, target)
pure def deferParked(v: ValueRequests, target: ParkedTarget): ValueRequests =
  { ...v, parkedChecks: checkedNow(v, target) }
pure def lawInactiveCheckResumesNothing(v: ValueRequests, target: ParkedTarget, registry: RS::RegistryObservation): bool =
  not(RS::mayAssessValue(RS::slopbotScope(registry))) implies
    checkParked(v, target, registry).deliveries == v.deliveries
pure def lawFailedReadResumesNothing(v: ValueRequests, target: ParkedTarget): bool =
  deferParked(v, target).deliveries == v.deliveries
```

## Story: Lease every source of a group or none

### Overlapping groups contend by permanent source ID

A running claim leases its complete source group in one conditional write.
A source ID stands for the permanent repository and pull request pair, so
changed content and different inference keys still contend. If any wanted
source belongs to another live claim's group, nothing is written. An
expired or finished claim no longer blocks. Every provider call and
publication rechecks both the request claim and the exact group. The clock
stays positive and the monotonic claim token counter stays non-negative.

```quint
pure def tokenLive(v: ValueRequests, token: int): bool =
  token > 0 and v.deliveries.some(d => d.token == token and liveClaim(d, v.now))
pure def canClaimGroup(v: ValueRequests, token: int, sources: Set[int]): bool =
  tokenLive(v, token) and sources.size() > 0 and not(v.groups.some(g => g.token == token))
    and v.groups.every(g => not(tokenLive(v, g.token)) or g.sources.intersect(sources).size() == 0)
pure def claimGroup(v: ValueRequests, token: int, sources: Set[int]): ValueRequests =
  { ...v, groups: v.groups.select(g => tokenLive(v, g.token)).append({ token: token, sources: sources }) }
pure def mayUseGroup(v: ValueRequests, token: int, sources: Set[int]): bool =
  tokenLive(v, token) and v.groups.some(g => g.token == token and g.sources.subseteq(sources) and sources.subseteq(g.sources))
pure def alwaysExclusiveLiveGroups(v: ValueRequests): bool =
  v.groups.every(a => v.groups.every(b => a.token == b.token or not(tokenLive(v, a.token))
    or not(tokenLive(v, b.token)) or a.sources.intersect(b.sources).size() == 0))
pure def alwaysOneGroupPerToken(v: ValueRequests): bool =
  v.groups.every(g => g.token > 0 and g.token <= v.lastToken and v.groups.select(o => o.token == g.token).length() == 1)
pure def alwaysOneLiveClaimPerPull(v: ValueRequests): bool =
  v.deliveries.every(a => v.deliveries.every(b => a.id == b.id or not(samePull(a.key, b.key))
    or not(liveClaim(a, v.now)) or not(liveClaim(b, v.now))))
pure def alwaysRowsMatchState(v: ValueRequests): bool =
  v.deliveries.every(d => d.id > 0 and validKey(d.key) and d.attempts >= 0 and d.incompleteSince >= 0
    and v.deliveries.select(o => o.id == d.id).length() == 1 and d.token <= v.lastToken
    and d.claims >= 0 and d.claims <= claimLimit and (d.state != Running implies d.claims == 0)
    and d.retries >= 0 and (d.state == Unread implies d.retries == 0) and (d.state == Completed implies d.retries == 0)
    and (d.state == Waiting and d.code != Retry implies d.retries == 0)
    and (d.state == Running implies d.token > 0 and d.leaseUntil > 0 and d.code == NoOutcome and d.retryAt == 0)
    and (d.state == Completed implies terminal(d.code) and d.retryAt == 0 and d.leaseUntil == 0)
    and (d.state == Waiting implies not(terminal(d.code)) and d.code != NoOutcome and d.leaseUntil == 0
      and (d.code != Parked implies d.retryAt > 0))
    and (d.state == Unread implies d.code == NoOutcome and d.token == 0 and d.attempts == 0 and d.incompleteSince == 0)
    and (resolving(d.code) implies d.incompleteSince == 0))
pure def alwaysRunWithinLimits(v: ValueRequests): bool =
  v.now > 0 and v.lastToken >= 0 and v.runClaims >= 0 and v.runClaims <= runRequests and v.runStartedAt >= 0 and v.runStartedAt <= v.now
pure def alwaysParkedChecksAreUnique(v: ValueRequests): bool =
  v.parkedChecks.every(c => c.checkedAt > 0 and c.checkedAt <= v.now
    and v.parkedChecks.select(o => o.target == c.target).length() == 1)
pure def stepPublishNeedsLiveGroupAndInstallation(before: ValueRequests, after: ValueRequests): bool =
  after.deliveries.some(d => d.code == Published and deliveryOf(before, d.id).code != Published) implies
    (I::active(before.install) and before.groups.some(g => tokenLive(before, g.token)))
pure def stepCompletedIsFinal(before: ValueRequests, after: ValueRequests): bool =
  before.deliveries.every(d => d.state == Completed implies after.deliveries.includes(d))
pure def pullAttempts(v: ValueRequests, k: PrKey): int =
  v.deliveries.foldl(0, (most, o) => if (samePull(o.key, k) and o.attempts > most) o.attempts else most)
pure def pullRetries(v: ValueRequests, k: PrKey): int =
  v.deliveries.foldl(0, (most, o) => if (samePull(o.key, k) and o.retries > most) o.retries else most)
pure def stepSourcesImmutable(before: ValueRequests, after: ValueRequests): bool =
  before.deliveries.every(d => deliveryOf(after, d.id).key == d.key and deliveryOf(after, d.id).receivedAt == d.receivedAt
    and deliveryOf(after, d.id).attempts >= d.attempts and deliveryOf(after, d.id).attempts <= pullAttempts(before, d.key) + 1)
pure def sometimesPublished(v: ValueRequests): bool = v.deliveries.some(d => d.code == Published)
pure def sometimesSiblingSettled(v: ValueRequests): bool =
  v.deliveries.some(d => d.state == Completed and d.claimedAt == 0)
pure def sometimesParkedResumed(v: ValueRequests): bool =
  v.deliveries.some(d => d.state == Waiting and d.code == Parked and d.retryAt > 0)
pure def sometimesParkedRotated(v: ValueRequests): bool =
  v.parkedChecks.length() > 0 and v.deliveries.some(d => parked(d))
pure def sometimesRunExhausted(v: ValueRequests): bool =
  v.runClaims == runRequests or (v.runStartedAt > 0 and v.now >= v.runStartedAt + runSeconds
    and v.deliveries.some(d => d.state == Unread))
pure def sometimesBackedOff(v: ValueRequests): bool = v.deliveries.some(d => d.attempts >= 2 and d.state == Waiting)
pure def sometimesRetriesBackedOff(v: ValueRequests): bool = v.deliveries.some(d => d.retries >= 2 and d.state == Waiting)
pure def sometimesHeldBack(v: ValueRequests): bool = v.deliveries.some(d => d.state == Unread and heldBack(v, d))
pure def sometimesExpiredSiblingSettled(v: ValueRequests): bool =
  v.deliveries.some(d => d.state != Running and d.token > 0 and d.claimedAt > 0 and v.deliveries.some(o =>
    o.id != d.id and o.key == d.key and o.claimedAt > d.claimedAt and o.state != Running and o.updatedAt == d.updatedAt))
pure def sometimesGapKeptThroughRetry(v: ValueRequests): bool =
  v.deliveries.some(d => d.incompleteSince > 0 and d.code != SourceIncomplete)
pure def sometimesExhausted(v: ValueRequests): bool = v.deliveries.some(d => d.code == AttemptsExhausted and d.incompleteSince > 0)
pure def sometimesContendedGroup(v: ValueRequests): bool = v.groups.length() > 1
pure def sometimesUnfinishedAbandoned(v: ValueRequests): bool =
  v.deliveries.some(d => d.code == AttemptsExhausted and d.attempts == 0 and d.incompleteSince > 0 and d.token >= 3)
```

### Samples cover siblings, renamed sources, contention and every outcome

```quint
pure val keyA: PrKey = { installation: 1, repository: 1, owner: "org", repo: "repo", pull: 1 }
pure val keyValues = Set(keyA, { ...keyA, owner: "renamed" }, { ...keyA, pull: 2 })
pure val deliveryIdValues = Set(1, 2, 3)
pure val tokenValues = Set(1, 2, 3, 4)
pure val secondsValues = Set(300, 3600, 86400)
pure val targetValues = Set({ repository: 1, owner: "org", repo: "repo" }, { repository: 1, owner: "renamed", repo: "repo" })
pure val eValues = Set({ delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true },
  { delivery: 2, kind: I::Suspend, sourceTime: 2, hasAccount: true, validTime: true })
pure val sourcesValues = Set(Set(1), Set(1, 2), Set(3))
pure val activeRegistry: RS::RegistryObservation = { lookup: RS::CurrentPath, registeredId: 1, observedId: 1,
  rowActive: true, manifestActive: true, retirement: RS::NotRetired, restriction: RS::Clear, flags: RS::NotFlagged }
pure val registryValues = Set(activeRegistry, { ...activeRegistry, rowActive: false })
pure val publishable: Observation = { threw: false, registry: activeRegistry, configured: true, repositoryMatches: true,
  valueStart: apiStart, pull: PullClosed, occurredAt: 1793491300, evidenceComplete: true, groupComplete: true, sources: Set(1),
  alreadyCurrent: false, admission: AdmitEligible, providerResult: true, authorityHeld: true }
pure val observationValues = Set(publishable, { ...publishable, threw: true },
  { ...publishable, registry: { ...activeRegistry, rowActive: false } }, { ...publishable, configured: false },
  { ...publishable, pull: PullMissing }, { ...publishable, pull: PullOpen }, { ...publishable, occurredAt: 1790000000 },
  { ...publishable, evidenceComplete: false }, { ...publishable, admission: AdmitExhausted },
  { ...publishable, admission: AdmitBudget }, { ...publishable, alreadyCurrent: true },
  { ...publishable, sources: Set(1, 2) }, { ...publishable, valueStart: 1793577600 },
  { ...publishable, valueStart: 1790000000 })
pure val installedValues = Set(true, false)
pure val leasedValues = Set(true, false)
pure val oValues = observationValues
pure val weight_claim = 2
pure val weight_finish = 2
pure val weight_record = 1
pure val weight_claimGroup = 2
pure val weight_startRun = 1
pure val weight_abandon = 1
pure val eval_witness_sometimesPublished = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("claim", 1),
  ("claimGroup", 1, Set(1)),
  ("finish", 1, 1, publishable)
)
pure val eval_witness_sometimesBackedOff = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("claim", 1),
  ("finish", 1, 1, { ...publishable, evidenceComplete: false }),
  ("elapse", 3600),
  "startRun",
  ("claim", 1),
  ("finish", 1, 2, { ...publishable, evidenceComplete: false })
)
pure val eval_witness_sometimesGapKeptThroughRetry = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("claim", 1),
  ("finish", 1, 1, { ...publishable, evidenceComplete: false }),
  ("elapse", 3600),
  "startRun",
  ("claim", 1),
  ("finish", 1, 2, { ...publishable, threw: true })
)
pure val eval_witness_sometimesExhausted = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("claim", 1),
  ("claimGroup", 1, Set(1)),
  ("finish", 1, 1, { ...publishable, admission: AdmitExhausted })
)
pure val eval_witness_sometimesUnfinishedAbandoned = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("claim", 1),
  ("elapse", 3600),
  "startRun",
  ("claim", 1),
  ("elapse", 3600),
  "startRun",
  ("claim", 1),
  ("elapse", 3600),
  ("abandon", 1)
)
pure val eval_witness_sometimesRetriesBackedOff = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("claim", 1),
  ("finish", 1, 1, { ...publishable, threw: true }),
  ("elapse", 3600),
  "startRun",
  ("claim", 1),
  ("finish", 1, 2, { ...publishable, threw: true })
)
pure val eval_witness_sometimesHeldBack = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("claim", 1),
  ("finish", 1, 1, { ...publishable, evidenceComplete: false }),
  ("record", 2, keyA)
)
pure val eval_witness_sometimesExpiredSiblingSettled = (
  ("applyInstallation", { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }),
  "startRun",
  ("record", 1, keyA),
  ("record", 2, keyA),
  ("claim", 1),
  ("elapse", 3600),
  "startRun",
  ("claim", 2),
  ("finish", 2, 2, { ...publishable, evidenceComplete: false })
)
```

## Story: Show the operator what holds the queue

> As the operator, I want the value queue's counts by repository, state,
> outcome and reason, so that I can see what keeps pull requests from being
> sized without reading the Worker log.

### The queue counts open only for the operator secret and name no pull request

`/api/v1/operator/value-queue` answers only a request whose
`Authorization` header carries the operator secret
(`OPERATOR_FEED_TOKEN`), checked the way every private operator route
checks its own secret: in constant time, and a secret shorter than 32
characters counts as unset. Without it the request gets the API's ordinary
not-found answer. With it a method other than `GET` or `HEAD` answers 405
`method_not_allowed`; a read answers
`{ schema: "slop-value-queue-v1", generatedAt, totals, rows }`, with
`Cache-Control: no-store`. `totals` counts all requests, how many are due now,
how many are completed and how many ended as `attempts-exhausted`, read from
the processing table and a count of requests without joining them, so the
routine check every half hour stays cheap. `rows` is empty unless the request
asks for `?rows=1`; then it holds one row per repository (owner and name as
received), state, outcome and reason with its count of requests, its count of
distinct pull requests and how many of its requests are due now. That join
reads every request, so it is for an operator looking by hand, never a
scheduled check. A request never claimed counts as `unread` and as due.
Operator decision, 11 December 2026: the half-hourly alert's full join was
the heaviest read on the database. The answer names no pull request, delivery, installation or
model text, and the read writes nothing. Operator decision, 4 December 2026.

```quint
type QueueAnswer = QueueNotFound | QueueMethodNotAllowed | QueueCounts
pure val valueQueueSchema = "slop-value-queue-v1"
pure val minimumSecretLength = 32
pure def queueOpen(secretLength: int, presentedMatches: bool): bool = secretLength >= minimumSecretLength and presentedMatches
pure def queueAnswer(secretLength: int, presentedMatches: bool, readRequest: bool): QueueAnswer =
  if (not(queueOpen(secretLength, presentedMatches))) QueueNotFound
  else if (not(readRequest)) QueueMethodNotAllowed
  else QueueCounts
pure def lawClosedQueueAnswersNothing(secretLength: int, presentedMatches: bool, readRequest: bool): bool =
  not(queueOpen(secretLength, presentedMatches)) implies queueAnswer(secretLength, presentedMatches, readRequest) == QueueNotFound
pure val secretLengthValues = Set(0, 31, 32, 64)
```
