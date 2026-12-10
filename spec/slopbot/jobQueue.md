# Slopbot job queue retries, dead letters and recovery

PRD section 5 requires visible retryable-failure outcomes and queue limits,
and PRD section 12 requires retry, interruption and recovery paths. Source is
`workers/slopbot/index.ts` (`queue`, `scheduled`),
`workers/slopbot/wrangler.toml` (`max_retries = 5`,
`dead_letter_queue = "slopbot-jobs-dlq"`), `workers/slopbot/persistence.ts`
(`ReviewBusyError`, `REVIEW_LEASE_SECONDS`) and
`workers/slopbot/maintainer-holds.ts` (`dispatchDueJobs`) at the pinned
development revision.

This unit owns the delivery of the messages for one logical job: the
message copies, their delivery count, retry delay, acknowledgement and dead
letter. The [webhook](./webhookDelivery.md) sends the first copy. The
handlers ([review](./review.md), [closure](./closure.md) and
[appeals](./appeals.md)) own the job's effects and their idempotence. Their
claims and one-time resolutions make a duplicate copy harmless.

## Story: Deliver a job at least once and stop after the retry limit

### A failed or contended handler retries with a bounded delay

The queue delivers a copy and the handler reports one result. A completed,
skipped or deliberately blocked job is acknowledged. Acknowledgement does
not resolve a durable row: a maintainer hold or appeal deadline is resolved
only when its handler writes the one-time resolution, and a handler that
returns early, for example because the hold is not yet due, acknowledges
the copy and leaves the row unresolved. A changed source
retries after 60 seconds. A review still claimed by another attempt retries
after the remaining claim time, at least 1 second and at most the
1200-second claim. A thrown failure retries after 60 seconds. Cloudflare
retries a copy at most five times, so its sixth failed delivery moves it to
the dead-letter queue. A send whose acknowledgement was lost can create a
second copy, so a copy is only a request to run the idempotent handler.
A waiting copy is delivered no earlier than its retry time, so its delivery
advances the clock to that time when the clock is behind it.

```quint
type JobKind = NoKind | ReviewJob | MaintainerHoldJob | AppealCommandJob | AppealDueJob | HumanSignalJob | ReadyLabelJob | ValueJob
type CopyState = Queued | Delivered | Acked | Waiting | DeadLettered
type HandlerResult = Done | Resolved | SourceChanged | Busy | Failed
type Copy = { id: int, state: CopyState, deliveries: int, availableAt: int }
type Durable = { exists: bool, resolved: bool, dueAt: int, queuedAt: int }
type JobQueue = { now: int, kind: JobKind, copies: List[Copy], nextId: int, durable: Durable }
pure val maxDeliveries = 6
pure val claimSeconds = 1200
pure val requeueAfter = 86400
pure val noDurable: Durable = { exists: false, resolved: false, dueAt: 0, queuedAt: 0 }
pure val noCopy: Copy = { id: 0, state: Acked, deliveries: 0, availableAt: 0 }
pure val initial: JobQueue = { now: 1, kind: NoKind, copies: List(), nextId: 1, durable: noDurable }
pure def copyOf(q: JobQueue, copyId: int): Copy = q.copies.nthOr(copyId - 1, noCopy)
pure def putCopy(prior: Copy, c: Copy, q: JobQueue): JobQueue =
  { ...q, copies: q.copies.listMap(old => if (old == prior) c else old) }
pure def withCopy(now: int, q: JobQueue): JobQueue =
  { ...q, copies: q.copies.append({ id: q.nextId, state: Queued, deliveries: 0, availableAt: now }),
    nextId: q.nextId + 1 }
pure def durableKind(kind: JobKind): bool = kind == MaintainerHoldJob or kind == AppealDueJob
pure def canSubmit(q: JobQueue, kind: JobKind, dueAt: int): bool =
  q.kind == NoKind and kind != NoKind and dueAt >= 0
pure def submit(q: JobQueue, kind: JobKind, dueAt: int): JobQueue =
  if (durableKind(kind)) { ...q, kind: kind, durable: { exists: true, resolved: false, dueAt: dueAt, queuedAt: 0 } }
  else withCopy(q.now, { ...q, kind: kind })
pure def canElapse(q: JobQueue, seconds: int): bool = seconds > 0
pure def elapse(q: JobQueue, seconds: int): JobQueue = { ...q, now: q.now + seconds }
pure def canDuplicate(q: JobQueue): bool = q.kind != NoKind and q.copies.length() > 0
pure def duplicate(q: JobQueue): JobQueue = withCopy(q.now, q)
pure def canDeliver(q: JobQueue, copyId: int): bool =
  val c = copyOf(q, copyId)
  c.id == copyId and copyId > 0 and (c.state == Queued or c.state == Waiting)
pure def deliver(q: JobQueue, copyId: int): JobQueue =
  val c = copyOf(q, copyId)
  putCopy(c, { ...c, state: Delivered, deliveries: c.deliveries + 1 },
    { ...q, now: if (c.availableAt > q.now) c.availableAt else q.now })
pure def retryDelay(result: HandlerResult, remaining: int): int =
  if (result == Busy) (if (remaining < 1) 1 else if (remaining > claimSeconds) claimSeconds else remaining) else 60
pure def canHandle(q: JobQueue, copyId: int, result: HandlerResult, remaining: int): bool =
  copyId > 0 and copyOf(q, copyId).id == copyId and copyOf(q, copyId).state == Delivered
    and (result == Resolved implies (q.durable.exists and q.now >= q.durable.dueAt))
    and ((q.kind == ValueJob and copyOf(q, copyId).deliveries > 1) implies result == Done)
pure def handle(q: JobQueue, copyId: int, result: HandlerResult, remaining: int): JobQueue =
  val c = copyOf(q, copyId)
  if (result == Done) putCopy(c, { ...c, state: Acked, availableAt: 0 }, q)
  else if (result == Resolved)
    putCopy(c, { ...c, state: Acked, availableAt: 0 }, { ...q, durable: { ...q.durable, resolved: true } })
  else if (c.deliveries >= maxDeliveries) putCopy(c, { ...c, state: DeadLettered, availableAt: 0 }, q)
  else putCopy(c, { ...c, state: Waiting, availableAt: q.now + retryDelay(result, remaining) }, q)
pure def lawBusyDelayStaysWithinClaim(remaining: int): bool =
  retryDelay(Busy, remaining) >= 1 and retryDelay(Busy, remaining) <= claimSeconds
pure def lawOtherRetriesWaitOneMinute(result: HandlerResult, remaining: int): bool =
  (result == SourceChanged or result == Failed) implies retryDelay(result, remaining) == 60
```

### A value job runs at most once and leaves recovery to its claim's lease

A value job carries one claimed [value request](./valueRequests.md) and its
claim token. Its first delivery runs the request. A later delivery of the
same copy, after a thrown failure or an invocation that was cut off, is
acknowledged without running: the claim it names keeps its lease, and the
request is due again, under a fresh claim, once that lease ends. A value job
therefore never retries inside the queue and never reaches the dead-letter
queue, so one request that keeps failing costs one invocation per lease and
holds up no other request.

```quint
pure def alwaysValueJobRunsAtMostTwice(q: JobQueue): bool =
  q.kind == ValueJob implies q.copies.every(c => c.deliveries <= 2 and c.state != DeadLettered
    and (c.state == Waiting implies c.deliveries == 1))
pure def sometimesValueRedeliveryAcked(q: JobQueue): bool =
  q.kind == ValueJob and q.copies.some(c => c.state == Acked and c.deliveries == 2)
```

### A due maintainer hold or appeal is sent when due and again after a day without resolution

A maintainer hold and an appeal deadline each keep a durable row, stored
with no send time. Every five-minute run selects at most 100 due,
unresolved rows that were never sent or whose last send is at least a day
old; the shell sends each job and then records the send time (in the abstract
model, `recordDispatch` is enabled whenever `canRedispatch` holds and at least
one copy has been enqueued). The first send
therefore happens only once the row is due. A send that succeeds before
its record fails is sent again on a later run, and an acknowledged copy
that did not resolve the row is sent again a day later. The row's
one-time resolution prevents a second effect. A review, appeal command or
human signal has no durable due row. Its only automatic recovery is
GitHub's next event for the item, or a [budget block resume](./budgetBlocks.md).

```quint
pure def canRedispatch(q: JobQueue): bool =
  q.durable.exists and not(q.durable.resolved) and q.now >= q.durable.dueAt
    and (q.durable.queuedAt == 0 or q.now - q.durable.queuedAt >= requeueAfter)
pure def redispatch(q: JobQueue): JobQueue = withCopy(q.now, q)
pure def canRecordDispatch(q: JobQueue): bool = canRedispatch(q) and q.copies.length() > 0
pure def recordDispatch(q: JobQueue): JobQueue = { ...q, durable: { ...q.durable, queuedAt: q.now } }
pure def leadsToDueRowIsSent(q: JobQueue, later: JobQueue): bool =
  canRedispatch(q) implies (later.copies.length() > q.copies.length() or later.durable.queuedAt > q.durable.queuedAt
    or later.durable.resolved)
pure val fair_redispatch = "weak"
pure val fair_recordDispatch = "weak"
```

### A dead-lettered job stays visible and the operator replays it from the dead-letter queue

The worker automatically records deliveries from the dead-letter queue for operator inspection; recording does not requeue a job. A review whose copies are all dead-lettered keeps its
failed review row and its public "could not complete" comment, which is
the retryable-failure outcome; GitHub's next event for the item may start
it again. The operator lists the queue at `GET /api/v1/operator/dlq`
under the operator secret (fifty rows by default, at most two hundred,
`includeReplayed=1` shows rows already replayed) and replays one job at
`POST /api/v1/operator/dlq/:id/replay`: the stored job is queued again
on `SLOPBOT_QUEUE` and the row is marked replayed with its replay count
raised by one. An unknown id answers 404, a stored job that no longer
parses answers 422, and an unavailable queue answers 503. The slop.cash
worker holds no queue, so it forwards the replay through the
`DlqReplayForwarder` to `POST /v1/operator/dlq/:id/replay` on the slopbot
worker, which answers only its own origin. The dead-lettered copy itself
stays terminal: replay queues a fresh copy of the stored job, it does not
resurrect the dead-lettered one. Whether recorded jobs should ever be automatically replayed is still
an owner decision.

```quint
pure def deadLettered(q: JobQueue): bool =
  q.copies.length() > 0 and q.copies.every(c => c.state == DeadLettered)
pure def alwaysDeliveriesBounded(q: JobQueue): bool =
  q.copies.every(c => c.deliveries >= 0 and c.deliveries <= maxDeliveries and c.id > 0 and c.id < q.nextId)
    and q.nextId == q.copies.length() + 1 and q.now >= 1
pure def alwaysDeadLetterOnlyAfterRetries(q: JobQueue): bool =
  q.copies.every(c => c.state == DeadLettered implies c.deliveries == maxDeliveries)
pure def alwaysWaitingHasTime(q: JobQueue): bool =
  q.copies.every(c => c.state == Waiting implies c.availableAt > 0 and c.deliveries > 0 and c.deliveries < maxDeliveries)
pure def alwaysQueuedUndelivered(q: JobQueue): bool =
  q.copies.every(c => (c.state == Queued implies c.deliveries == 0) and (c.state == Delivered implies c.deliveries > 0)
    and (c.state == Acked implies c.availableAt == 0))
pure def alwaysDurableOnlyForDurableKinds(q: JobQueue): bool =
  (q.durable.exists implies durableKind(q.kind)) and (q.durable.resolved implies q.durable.exists)
    and (q.kind == NoKind implies q.copies.length() == 0)
    and ((q.kind != NoKind and not(durableKind(q.kind))) implies q.copies.length() > 0)
pure def alwaysDurableSentOnlyWhenDue(q: JobQueue): bool =
  q.durable.exists implies ((q.copies.length() > 0 implies q.now >= q.durable.dueAt)
    and (q.durable.queuedAt > 0 implies q.durable.queuedAt >= q.durable.dueAt and q.copies.length() > 0))
pure def stepTerminalCopiesStay(before: JobQueue, after: JobQueue): bool =
  before.copies.every(c => (c.state == Acked or c.state == DeadLettered) implies after.copies.includes(c))
pure def stepResolutionIsFinal(before: JobQueue, after: JobQueue): bool =
  before.durable.resolved implies after.durable.resolved
pure def stepResolutionNeedsAHandledCopy(before: JobQueue, after: JobQueue): bool =
  (after.durable.resolved and not(before.durable.resolved)) implies before.copies.some(c => c.state == Delivered)
pure def sometimesAcked(q: JobQueue): bool = q.copies.some(c => c.state == Acked)
pure def sometimesDeadLettered(q: JobQueue): bool = q.kind == ReviewJob and deadLettered(q)
pure def sometimesDuplicateHandledAfterAck(q: JobQueue): bool =
  q.kind == ReviewJob and copyOf(q, 1).state == Acked and copyOf(q, 2).deliveries > 0
pure def sometimesAckedButUnresolved(q: JobQueue): bool =
  q.kind == MaintainerHoldJob and q.copies.some(c => c.state == Acked) and not(q.durable.resolved)
pure def sometimesHoldResent(q: JobQueue): bool =
  q.kind == MaintainerHoldJob and copyOf(q, 1).state == Acked and copyOf(q, 2).state == Acked and q.durable.resolved
pure val kindValues = Set(ReviewJob, MaintainerHoldJob, AppealDueJob, AppealCommandJob, ValueJob)
pure val dueAtValues = Set(0, 2)
pure val secondsValues = Set(1200, 86400)
pure val copyIdValues = Set(1, 2, 3)
pure val resultValues = Set(Done, Resolved, SourceChanged, Busy, Failed)
pure val remainingValues = Set(0, 30, 5000)
pure val weight_deliver = 12
pure val weight_handle = 12
pure val weight_elapse = 2
```
