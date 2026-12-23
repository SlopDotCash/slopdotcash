# Slopbot webhook delivery and retained sources

PRD sections 5 and 7 restrict review and scoring to the current registered
scope and preserve maintainer reopen decisions. This unit owns one GitHub
delivery ID's receipt and independent valuation and reopen source bindings.
The review, value and appeal consumers own their eventual decisions. The
webhook may queue work without knowing whether it will later be authorized.

At pinned source `78eed5564d796119d82ae541c36b0c770263dc5f`,
`workers/slopbot/index.ts` verifies the body and selects work,
`persistence.ts` owns the receipt, `value-requests.ts` and
`reopen-source.ts` pin their independent source identities, and
`review.ts` checks the current maintainer before confirming a reopen.
The retained `bot_webhook_delivery` model assumes a general original
payload binding and requires a queue send before completion. Actual ordinary
receipts store an event name and processed time. They also complete for
ignored, valuation-only, refused and no-decision outcomes.

## Story: Authenticate exact bytes before claiming a receipt

### Bounded bytes and strict object decoding are required

The route accepts POST to `/github/webhook`. Read up to 25 MiB from the
stream even when its declared length is absent or inaccurate. Check the
HMAC-SHA256 signature of the exact received byte buffer before extracting
the delivery ID, decoding fatal UTF-8 and parsing a non-null JSON object
that is not an array. A corrected signed request may retry after any ingress
refusal with the same delivery ID. Byte, signature, and strict parsing truth
belong to the native adapter. The model passes one immutable byte record,
its digest and the count of bytes actually read, between those adapter
operations, so the size bound, the signature and the decoder all refer to
the same buffer. The read stops one byte past the limit. Nothing writes the
body or signature to storage.

```quint
import repositoryScope as RS from "./repositoryScope"
import installation as I from "./installation"
type Bytes = { digest: str, length: int }
type GithubEvent = Installation | PullRequest | Issue | PullReview | ReviewComment | IssueComment | Other
type Ingress = AwaitingSignature | AwaitingDecode | CanClaim | InspectValue | InspectQueue | PersistReopen | SendQueue | AwaitCompletion | InstallPending | Disposed
type Outcome = NoReply | WrongRoute | TooLarge | WrongSignature | Malformed | Duplicate | NotRegistered
  | ReopenUnavailable | Ignored | ValuationPending | Queued | Failed
type OrdinaryReceipt = NoReceipt | PendingReceipt | ProcessedReceipt
type JobKind = NoJob | Review | Appeal | AppealCommand | HumanReopen
type JobScope = NoScope | OrdinaryReview | SecurityReview | ReversalWork
type ItemKind = IssueItem | PullItem
type ItemState = OpenItem | ClosedByBot | ClosedByOther | ClosedUnknown
type ReopenDecision = NoDecision | AuthorAppeal | MaintainerDecision
type Ack = QueuedAndAcked | QueueRejected | QueuedAckLost
type ValueSource = { installation: int, repository: int, owner: str, repo: str, pull: int }
type ReopenSource = { installation: int, repository: int, kind: ItemKind, number: int,
  sender: int, node: str, revision: str, occurred: int }
type ReopenObservation = { source: ReopenSource, node: str, currentRevision: str, author: int,
  itemState: ItemState, maintainer: bool, existingDebit: bool, reversalOnly: bool }
type Body = { event: GithubEvent, deliveryId: str, valueCandidate: bool, value: ValueSource,
  job: JobKind, reopen: ReopenSource, publicRepo: bool, selfSender: bool, qualityReceipt: bool,
  change: I::InstallEvent }
type Request = { id: int, bytes: Bytes, phase: Ingress, status: int, result: Outcome, body: Body,
  valued: bool, scope: JobScope, completion: Outcome }
type Webhook = { deliveryId: str, receipt: OrdinaryReceipt, firstEvent: GithubEvent, exists: bool,
  installationProcessed: bool, value: ValueSource, reopen: ReopenSource, confirmed: bool,
  requests: List[Request], sends: int, install: I::Installation, installDelivery: int }
pure val noValue: ValueSource = { installation: 0, repository: 0, owner: "", repo: "", pull: 0 }
pure val noReopen: ReopenSource = { installation: 0, repository: 0, kind: IssueItem, number: 0,
  sender: 0, node: "", revision: "", occurred: 0 }
pure val noChange: I::InstallEvent = { delivery: 0, kind: I::OtherInstallAction, sourceTime: 0, hasAccount: false,
  validTime: false }
pure val noBody: Body = { event: Other, deliveryId: "", valueCandidate: false, value: noValue,
  job: NoJob, reopen: noReopen, publicRepo: false, selfSender: false, qualityReceipt: false, change: noChange }
pure val noBytes: Bytes = { digest: "", length: 0 }
pure val noRequest: Request = { id: 0, bytes: noBytes, phase: Disposed, status: 0, result: NoReply,
  body: noBody, valued: false, scope: NoScope, completion: NoReply }
pure val initial: Webhook = { deliveryId: "", receipt: NoReceipt, firstEvent: Other, exists: false,
  installationProcessed: false, value: noValue, reopen: noReopen, confirmed: false, requests: List(), sends: 0,
  install: I::initial, installDelivery: 0 }
pure def request(w: Webhook, requestId: int): Request = w.requests.select(r => r.id == requestId).nthOr(0, noRequest)
pure def updateRequest(r: Request, w: Webhook): Webhook =
  { ...w, requests: w.requests.listMap(old => if (old.id == r.id) r else old) }
pure def answer(r: Request, status: int, reply: Outcome, w: Webhook): Webhook =
  updateRequest({ ...r, phase: Disposed, status: status, result: reply }, w)
pure def canReceive(w: Webhook, requestId: int): bool = requestId > 0 and request(w, requestId).id == 0
pure def receive(w: Webhook, requestId: int, bytes: Bytes, route: bool): Webhook =
  val bounded = bytes.length >= 0 and bytes.length <= 26214400 and bytes.digest != ""
  val accepted = route and bounded
  { ...w, requests: w.requests.append({ ...noRequest, id: requestId, bytes: bytes,
    phase: if (accepted) AwaitingSignature else Disposed, status: if (accepted) 0 else if (route) 413 else 404,
    result: if (accepted) NoReply else if (route) TooLarge else WrongRoute }) }
pure def canAuthenticate(w: Webhook, requestId: int): bool = request(w, requestId).phase == AwaitingSignature
pure def authenticate(w: Webhook, requestId: int, signedBytes: Bytes, verifiedHmac: bool): Webhook =
  val r = request(w, requestId)
  if (verifiedHmac and signedBytes == r.bytes) updateRequest({ ...r, phase: AwaitingDecode }, w)
  else answer(r, 401, WrongSignature, w)
pure def canDecode(w: Webhook, requestId: int): bool = request(w, requestId).phase == AwaitingDecode
pure def decode(w: Webhook, requestId: int, decodedBytes: Bytes, strictUtf8: bool, jsonObject: bool, body: Body): Webhook =
  val r = request(w, requestId)
  val changeParsed = if (body.event == Installation) body.change.delivery > 0 and body.change.sourceTime >= 0
    else body.change == noChange
  if (decodedBytes == r.bytes and strictUtf8 and jsonObject and body.deliveryId != "" and changeParsed and
    (w.deliveryId == "" or body.deliveryId == w.deliveryId))
    updateRequest({ ...r, body: body, phase: CanClaim }, w)
  else answer(r, 400, Malformed, w)
```

## Story: Record the delivery and make independent routing decisions

Before the claim, a verified `pull_request` `closed` or `reopened` delivery
also writes the pull request's outcome on the trace runs that opened it,
under the contributor rule
[A pull request's merge or close reaches the runs that opened it from GitHub, never from the agent](../contributor/traceServer.md#a-pull-requests-merge-or-close-reaches-the-runs-that-opened-it-from-github-never-from-the-agent).
That write is independent of the receipt, and a failure to write it never
changes the webhook's answer.

### An ordinary pending receipt does not claim exclusive execution

A processed receipt replies as duplicate before the value or queue path.
Concurrent pending requests can both advance. Installation receipts use
a separate completion flag and require the retained event to have the
installation kind. The change applied is the one decoded from the
authenticated bytes of this delivery, and the first claimed request fixes
its GitHub delivery number, so a request for the same delivery ID cannot
apply a different change. The [installation](./installation.md) change, its
owner notices and the completion flag commit in one batch. This machine
holds one delivery ID; the order of changes across deliveries is checked
in the installation unit. A failed batch or an
invalid GitHub source time leaves the flag unset, so a redelivery retries
without running ordinary release. Ordinary release deletes the receipt only
when no reopen source was retained and no value request names this
delivery: `slopbot_value_requests.delivery_id` references the receipt, so
the delete fails and the receipt stays (`releaseDelivery` in
`persistence.ts`; migration `0050`).

```quint
pure def canClaim(w: Webhook, requestId: int): bool =
  val r = request(w, requestId)
  r.phase == CanClaim and (w.deliveryId == "" or r.body.deliveryId == w.deliveryId)
pure def claim(w: Webhook, requestId: int): Webhook =
  val r = request(w, requestId)
  val installation = r.body.event == Installation
  val duplicate = if (installation) w.exists and (w.firstEvent != Installation or w.installationProcessed)
    else w.receipt == ProcessedReceipt
  val stored = if (w.exists) w else { ...w, exists: true, deliveryId: r.body.deliveryId,
    firstEvent: r.body.event, receipt: PendingReceipt,
    installDelivery: if (w.installDelivery == 0) r.body.change.delivery else w.installDelivery }
  if (duplicate) answer(r, 202, Duplicate, w)
  else updateRequest({ ...r, phase: if (installation) InstallPending else InspectValue }, stored)
pure def canFinishInstallation(w: Webhook, requestId: int, committed: bool): bool =
  request(w, requestId).phase == InstallPending and w.exists and w.firstEvent == Installation
    and request(w, requestId).body.change.delivery == w.installDelivery and w.installDelivery > 0
pure def finishInstallation(w: Webhook, requestId: int, committed: bool): Webhook =
  val r = request(w, requestId)
  val change = r.body.change
  if (committed and I::canDeliver(w.install, change) and (change.validTime or not(change.hasAccount)))
    answer(r, 202, Ignored, { ...w, installationProcessed: true, install: I::deliver(w.install, change) })
  else if (committed and I::canDeliver(w.install, change)) answer(r, 500, Failed, { ...w, install: I::deliver(w.install, change) })
  else answer(r, 503, Failed, w)
pure def releaseOrdinary(r: Request, w: Webhook): Webhook =
  answer(r, 503, Failed, if (w.reopen != noReopen or w.value != noValue) w
    else { ...w, receipt: NoReceipt, exists: false, installationProcessed: false, firstEvent: Other })
```

### Current registration determines valuation and queue scope

The strict payload adapter derives the native `VALUE_ACTIONS` and `jobFor`
outputs from authenticated bytes. It recognizes GitHub's exact event/action
pairs, normalizes source identifiers and comment commands, and keeps only
known kinds. Ordinary review excludes a private repository and self-sent
work except the exact recognized quality-comment marker and comment identity.
Only active contributor registration can write the immutable value request,
and only while the receipt it references exists.
A delivery whose payload states that its pull request is still open is not a
value candidate, unless it is the reopen itself: an open pull request has
nothing to size, and its merge or close, and every delivery after that,
queues the request (operator decision, 13 December 2026). A payload that
states no pull request state stays a candidate. A delivery whose payload
states that its pull request was closed without a merge while it still
carries `slopbot:fee-needed` and not `slopbot:fee-paid` is not a value
candidate either: a pull request whose submission fee was never paid is
never sized (operator decision, 14 December 2026). A payload that states
its pull request is merged also lists the pull request for the value queue's
[merged-first order](./valueRequests.md#merged-pull-requests-are-the-first-never-started-requests-of-a-run),
in the same write as its request (operator decision, 21 December 2026).
Only a standout is a value candidate: a delivery whose payload states that
its pull request is merged and changes at least 300 lines, added and deleted
together. Every other accepted merge is worth the
[standard size](../points/allocation.md) as it lands and never waits for a
size, a delivery that states no line counts asks for none, and a pull request
closed without a merge is not sized (operator decision, 23 December 2026).
The guarded write compares installation, repository ID, owner/name and PR
number for the same delivery. It independently rechecks registration. A
paused, flagged or quarantined project can queue security-only review.
A retired registered project can queue appeal, appeal command or human
reopen for reversal only. Registration lookup errors are recoverable
failures. An absent job may finish as ignored or valuation pending.

```quint
pure val standoutLines = 300
type SizedPull = { merged: bool, changedLines: int }
pure def standout(pull: SizedPull): bool = pull.merged and pull.changedLines >= standoutLines
pure def validValue(v: ValueSource): bool = v.installation > 0 and v.repository > 0 and v.pull > 0
  and v.owner != "" and v.repo != ""
pure def canInspectValue(w: Webhook, requestId: int): bool = request(w, requestId).phase == InspectValue
pure def inspectValue(w: Webhook, requestId: int, registration: RS::RegistryObservation,
  writeRegistration: RS::RegistryObservation, lookupOk: bool): Webhook =
  val r = request(w, requestId)
  val wants = r.body.valueCandidate and RS::slopbotScope(registration) == RS::Contributor
  val value = r.body.value
  val conflict = wants and (not(w.exists) or RS::slopbotScope(writeRegistration) != RS::Contributor or not(validValue(value))
    or (w.value != noValue and w.value != value))
  if (not(lookupOk) or conflict) releaseOrdinary(r, w)
  else updateRequest({ ...r, phase: InspectQueue, valued: wants },
    { ...w, value: if (wants) value else w.value })
pure def qualifiedJob(body: Body): JobKind =
  if (not(body.publicRepo) or (body.selfSender and not(body.job == Review and body.qualityReceipt))) NoJob
  else body.job
pure def queueScope(job: JobKind, scope: RS::Scope): JobScope =
  if (job == NoJob) NoScope
  else if (scope == RS::Contributor) OrdinaryReview
  else if (scope == RS::SecurityOnly) SecurityReview
  else if (scope == RS::ReversalOnly and (job == Appeal or job == AppealCommand or job == HumanReopen)) ReversalWork
  else NoScope
pure def canInspectQueue(w: Webhook, requestId: int): bool = request(w, requestId).phase == InspectQueue
pure def inspectQueue(w: Webhook, requestId: int, registration: RS::RegistryObservation, lookupOk: bool): Webhook =
  val r = request(w, requestId)
  val job = qualifiedJob(r.body)
  val scope = queueScope(job, RS::slopbotScope(registration))
  if (job == NoJob) updateRequest({ ...r, phase: AwaitCompletion,
    completion: if (r.valued) ValuationPending else Ignored }, w)
  else if (not(lookupOk)) releaseOrdinary(r, w)
  else if (scope == NoScope) updateRequest({ ...r, phase: AwaitCompletion, completion: NotRegistered }, w)
  else updateRequest({ ...r, scope: scope, completion: Queued, phase: if (job == HumanReopen) PersistReopen else SendQueue }, w)
```

### An opened pull request carrying the participation footer waits 60 seconds for its receipt while the evidence switch is on

While `SLOPBOT_EVIDENCE_CLOSURE_ENABLED` is exactly `"true"`, the review job
of a `pull_request` delivery with action `opened`, whose body is a string
carrying the Slop participation footer, is sent to the queue with a
60-second delay, so that its participation receipt can land before the
review runs. Every other job is sent with no delay: an edited or reopened
pull request, a body that is absent or has no footer, an appeal, an appeal
command, a human reopen, and any job while the switch has any other value.
The adapter decides the switch, the event and action, and the footer from
the authenticated payload; the delay changes only when the job is first
delivered, never its scope, source or retry policy.

```quint
pure val receiptDelaySeconds = 60
pure def queueDelaySeconds(evidenceSwitch: bool, job: JobKind, openedPullRequest: bool, carriesFooter: bool): int =
  if (evidenceSwitch and job == Review and openedPullRequest and carriesFooter) receiptDelaySeconds else 0
pure def lawOnlyAnOpenedFooterReviewWaits(evidenceSwitch: bool, job: JobKind, openedPullRequest: bool,
  carriesFooter: bool): bool =
  (queueDelaySeconds(evidenceSwitch, job, openedPullRequest, carriesFooter) > 0)
    iff (evidenceSwitch and job == Review and openedPullRequest and carriesFooter)
pure def lawDelayIsZeroOrOneMinute(evidenceSwitch: bool, job: JobKind, openedPullRequest: bool,
  carriesFooter: bool): bool =
  queueDelaySeconds(evidenceSwitch, job, openedPullRequest, carriesFooter) == 0
    or queueDelaySeconds(evidenceSwitch, job, openedPullRequest, carriesFooter) == receiptDelaySeconds
```

## Story: Redeliver the deliveries Slopbot failed to accept

GitHub never resends a webhook by itself, so a delivery the route answered
with a server error (for example a 503 while the database is overloaded) is
lost unless something asks for it again (operator decision, 16 December
2026). Slopbot's five-minute cron does that. Each GitHub delivery entry has a
numeric id, the delivery GUID shared by the original and every redelivery of
it, its status code, its delivery time and whether it is a redelivery.

### A failed delivery is redelivered at most three times, never once accepted, and at most 100 a run

With the App's own JWT the job reads `GET /app/hook/deliveries`, 100 entries
a page and newest first, following GitHub's next-page cursor, at most 50
pages a run (raised from 10 by operator decision, 17 December 2026). GitHub's numeric delivery ids are larger than a JavaScript number holds
exactly, so the job reads each id as exact text from the raw answer and uses
it only to name the entry it asks for, and it orders entries by their
delivery time in milliseconds; an entry with an unreadable id or time is
skipped. One stored scan row keeps the latest delivery time already
examined and an unfinished walk: its newest delivery time and the cursor of
the page to read next. A walk starts at the newest entry that is at least five minutes
old, so an attempt still in flight is not judged, and ends at the examined
time, at an entry older than 70 hours (GitHub keeps three days) or at the end
of the list; its newest time then becomes the examined time. A walk longer than one run
resumes from its saved cursor, and a cursor GitHub refuses drops the
aborted walk's pending candidates (those newer than the examined time,
whose unread tail was never checked for acceptance) and starts a new walk,
which recollects what is still listed; candidates a finished walk left
past the per-run cap stay pending. The drop and the cursor reset apply
only while the stored scan still holds the walk that was resumed, in one
batch, so a late refusal from an overlapping run cannot drop the
candidates a finished walk left past the cap.

An entry is failed when its status code is 0 or at least 500; a 4xx answer
is a refusal that a resend would repeat. An accepted redelivery (status 2xx)
marks its GUID accepted. A failed entry is redelivered only when its GUID
has no accepted redelivery, no later entry of the same GUID in this run was
accepted, fewer than three redeliveries were asked for that GUID, it was
delivered after the last entry redelivered for that GUID, and fewer than 100 were
redelivered in this run. Because an accepted redelivery can sit on a later
page than the failed entry it settles, a walk first collects its failed
candidates (the newest per GUID, in stored pending rows) and asks for none
of them until the walk ends, so acceptance evidence anywhere in the walk
settles its GUID first, removing its pending row even when that row sits
past the newest 100 candidates a run loads. A walk paused at 50 pages keeps its candidates in
the pending rows and resumes from its cursor without asking for any of
them; the examined time does not advance past them. When the walk ends the
job asks for the newest candidates first, at most 100 a run, and candidates
past that cap stay pending for a later run, which still applies any newer
acceptance evidence before asking. The GUID's row is claimed in one statement before
`POST /app/hook/deliveries/{id}/attempts` is sent, so overlapping runs never
ask twice for one entry, and a send that fails still counts as an attempt.
Rows older than the window are removed. The job reads and writes only the scan row, the
rows of the GUIDs on the page it holds, and the newest pending candidate
rows, by key. It logs one summary line
`slopbot webhook redelivery` with the entries seen, failed, redelivered and
skipped, and any failure only by its tag; it never fails another cron job.

```quint
type Redelivery = { attempts: int, lastRedelivered: int, accepted: bool }
pure val noRedelivery: Redelivery = { attempts: 0, lastRedelivered: 0, accepted: false }
pure val redeliveryAttemptsPerGuid = 3
pure val redeliveriesPerRun = 100
pure val redeliveryPagesPerRun = 50
pure val redeliverySettleSeconds = 300
pure val redeliveryWindowSeconds = 252000
pure def failedDeliveryStatus(status: int): bool = status == 0 or status >= 500
pure def acceptedDeliveryStatus(status: int): bool = status >= 200 and status < 300
pure def inRedeliveryWindow(ageSeconds: int): bool =
  ageSeconds >= redeliverySettleSeconds and ageSeconds <= redeliveryWindowSeconds
pure def redelivers(status: int, delivery: int, ageSeconds: int, record: Redelivery, laterAccepted: bool,
  sentThisRun: int): bool =
  failedDeliveryStatus(status) and inRedeliveryWindow(ageSeconds) and not(laterAccepted) and not(record.accepted)
    and record.attempts < redeliveryAttemptsPerGuid and delivery > record.lastRedelivered
    and sentThisRun < redeliveriesPerRun
pure def afterRedelivery(record: Redelivery, delivery: int): Redelivery =
  { ...record, attempts: record.attempts + 1, lastRedelivered: delivery }
pure def afterAccepted(record: Redelivery): Redelivery = { ...record, accepted: true }
pure def lawRedeliversOnlyAFailedDelivery(status: int, delivery: int, ageSeconds: int, record: Redelivery,
  laterAccepted: bool, sentThisRun: int): bool =
  redelivers(status, delivery, ageSeconds, record, laterAccepted, sentThisRun) implies failedDeliveryStatus(status)
pure def lawNeverRedeliversAnAcceptedGuid(status: int, delivery: int, ageSeconds: int, record: Redelivery,
  laterAccepted: bool, sentThisRun: int): bool =
  (laterAccepted or record.accepted) implies not(redelivers(status, delivery, ageSeconds, record, laterAccepted, sentThisRun))
pure def lawAtMostThreeRedeliveriesPerGuid(status: int, delivery: int, ageSeconds: int, record: Redelivery,
  laterAccepted: bool, sentThisRun: int): bool =
  redelivers(status, delivery, ageSeconds, record, laterAccepted, sentThisRun)
    implies afterRedelivery(record, delivery).attempts <= redeliveryAttemptsPerGuid
pure def lawRunIsBounded(status: int, delivery: int, ageSeconds: int, record: Redelivery, laterAccepted: bool,
  sentThisRun: int): bool =
  sentThisRun >= redeliveriesPerRun implies not(redelivers(status, delivery, ageSeconds, record, laterAccepted, sentThisRun))
pure def lawAnEntryIsAskedForOnce(status: int, delivery: int, ageSeconds: int, record: Redelivery,
  laterAccepted: bool, sentThisRun: int): bool =
  redelivers(status, delivery, ageSeconds, record, laterAccepted, sentThisRun)
    implies not(redelivers(status, delivery, ageSeconds, afterRedelivery(record, delivery), laterAccepted, 0))
pure def lawAcceptedStaysAccepted(status: int, delivery: int, ageSeconds: int, record: Redelivery, sentThisRun: int): bool =
  not(redelivers(status, delivery, ageSeconds, afterAccepted(record), false, sentThisRun))
pure val statusValues = Set(0, 200, 204, 404, 500, 503)
pure val deliveryValues = Set(1, 2, 3)
pure val ageSecondsValues = Set(0, 299, 300, 252000, 252001)
pure val recordValues = Set(noRedelivery, { attempts: 1, lastRedelivered: 2, accepted: false },
  { attempts: 2, lastRedelivered: 1, accepted: false }, { attempts: 3, lastRedelivered: 1, accepted: false },
  { attempts: 1, lastRedelivered: 1, accepted: true })
pure val sentThisRunValues = Set(0, 99, 100, 101)
```

## Story: Recover an uncertain queue submission without changing source authority

### An accepted reopen pins exact source before sending

The native adapter validates and records only safe metadata. A pull request
reopen binds its exact head SHA. An issue reopen binds the SHA-256 of the
normalized title/body join. The adapter validates the event timestamp and
node identity and discards the original source text. A changed reopen under
the same delivery ID refuses. An unavailable source completes with no
decision. A queue attempt may fail before storage or succeed while its
acknowledgment is lost. An error releases an ordinary receipt unless a
reopen source was retained. The separate valuation request survives either
failure. An unexpected error thrown while a claimed ordinary request is
valued, looked up, bound, sent or completed releases through the same path
before the error propagates (the `catch` around ordinary routing in
`workers/slopbot/index.ts`). An installation request, and a request not yet
claimed, never releases: the release sits only around ordinary routing. A
successful send enters final receipt completion. A completion failure is
recoverable through the same ordinary release path. Completion
does not establish exactly-once queue delivery. An overlapping ordinary
request can release the row before another completes, and the latter
source's completion update can affect zero rows. The adapter still returns
the response determined by that request.

```quint
pure def validReopen(s: ReopenSource): bool = s.installation > 0 and s.repository > 0 and s.number > 0
  and s.sender > 0 and s.node != "" and s.revision != "" and s.occurred > 0
pure def canBindReopen(w: Webhook, requestId: int): bool = request(w, requestId).phase == PersistReopen
pure def bindReopen(w: Webhook, requestId: int, strictSource: bool): Webhook =
  val r = request(w, requestId)
  val source = r.body.reopen
  if (not(strictSource) or not(validReopen(source))) updateRequest({ ...r, phase: AwaitCompletion, completion: ReopenUnavailable }, w)
  else if (not(w.exists) or (w.reopen != noReopen and w.reopen != source)) releaseOrdinary(r, w)
  else updateRequest({ ...r, phase: SendQueue }, { ...w, reopen: source })
pure def canSend(w: Webhook, requestId: int): bool = request(w, requestId).phase == SendQueue
pure def send(w: Webhook, requestId: int, ack: Ack): Webhook =
  val r = request(w, requestId)
  val sent = { ...w, sends: w.sends + (if (ack == QueueRejected) 0 else 1) }
  if (ack == QueuedAndAcked) updateRequest({ ...r, phase: AwaitCompletion }, sent)
  else releaseOrdinary(r, sent)
pure def canComplete(w: Webhook, requestId: int): bool = request(w, requestId).phase == AwaitCompletion
pure def complete(w: Webhook, requestId: int, committed: bool): Webhook =
  val r = request(w, requestId)
  if (committed) answer(r, 202, r.completion,
    if (w.exists) { ...w, receipt: ProcessedReceipt } else w)
  else releaseOrdinary(r, w)
pure def routingPhase(p: Ingress): bool =
  p == InspectValue or p == InspectQueue or p == PersistReopen or p == SendQueue or p == AwaitCompletion
pure def canFailRouting(w: Webhook, requestId: int): bool = routingPhase(request(w, requestId).phase)
pure def failRouting(w: Webhook, requestId: int): Webhook = releaseOrdinary(request(w, requestId), w)
```

### A downstream reopen decision rechecks the exact retained source

A recorded source alone is not a maintainer decision. The consumer checks
that job and retained source identities agree, the same GitHub node is
current, and its state is open or a close it may reconcile. An author reopen
is only an appeal for the exact currently reopened revision. A verified
maintainer decision names the event's original revision, even after a push.
Reversal-only processing needs an existing debit. Confirmation remains
idempotent and separate from cleanup, GitHub changes and Points reversals.

```quint
pure def reopenDecision(evidence: ReopenObservation, w: Webhook): ReopenDecision =
  val source = w.reopen
  val usable = source != noReopen and source == evidence.source and source.node == evidence.node
    and evidence.itemState != ClosedByOther and (not(evidence.reversalOnly) or evidence.existingDebit)
  if (not(usable)) NoDecision
  else if (source.sender == evidence.author) if (source.revision == evidence.currentRevision) AuthorAppeal else NoDecision
  else if (evidence.maintainer) MaintainerDecision else NoDecision
pure def canConfirmReopen(w: Webhook, evidence: ReopenObservation): bool =
  not(w.confirmed) and reopenDecision(evidence, w) == MaintainerDecision
pure def confirmReopen(w: Webhook, evidence: ReopenObservation): Webhook = { ...w, confirmed: true }
pure def alwaysConfirmedSource(w: Webhook): bool = w.confirmed implies w.reopen != noReopen
pure def alwaysReopenHasReceipt(w: Webhook): bool = w.reopen != noReopen implies w.exists
pure def alwaysValueRequestHasReceipt(w: Webhook): bool = w.value != noValue implies w.exists
pure def sometimesValuedReceiptKeptAfterFailure(w: Webhook): bool =
  w.value != noValue and w.reopen == noReopen and w.receipt == PendingReceipt
    and w.requests.some(r => r.result == Failed)
pure def stepValueSourceImmutable(before: Webhook, after: Webhook): bool = before.value != noValue implies after.value == before.value
pure def stepReopenSourceImmutable(before: Webhook, after: Webhook): bool = before.reopen != noReopen implies after.reopen == before.reopen
pure def sometimesValued(w: Webhook): bool = w.value != noValue
pure def sometimesReleased(w: Webhook): bool = w.sends > 0 and not(w.exists)
pure def sometimesReopenRetained(w: Webhook): bool = w.reopen != noReopen and w.sends > 0 and w.receipt == PendingReceipt
pure def sometimesConfirmed(w: Webhook): bool = w.confirmed
pure val sourceValue: ValueSource = { installation: 1, repository: 1, owner: "owner", repo: "repo", pull: 1 }
pure val sourceReopen: ReopenSource = { installation: 1, repository: 1, kind: PullItem, number: 1,
  sender: 2, node: "node", revision: "head", occurred: 1 }
pure val reviewBody: Body = { ...noBody, event: PullRequest, deliveryId: "delivery", publicRepo: true, job: Review }
pure val valueBody: Body = { ...reviewBody, valueCandidate: true, value: sourceValue, job: NoJob }
pure val reopenBody: Body = { ...reviewBody, job: HumanReopen, valueCandidate: true, value: sourceValue, reopen: sourceReopen }
pure val createdChange: I::InstallEvent = { delivery: 1, kind: I::Created, sourceTime: 1, hasAccount: true, validTime: true }
pure val bodyValues = Set(reviewBody, valueBody, reopenBody,
  { ...reviewBody, event: Installation, job: NoJob, change: createdChange },
  { ...reviewBody, event: Installation, job: NoJob, change: { ...createdChange, kind: I::Suspend, validTime: false } })
pure val evidenceValues = Set({source: sourceReopen, node: "node", currentRevision: "next", author: 1,
  itemState: OpenItem, maintainer: true, existingDebit: true, reversalOnly: false})
pure val requestIdValues = Set(1, 2)
pure val bodyBytes: Bytes = { digest: "body", length: 26214400 }
pure val bytesValues = Set(bodyBytes, { digest: "body", length: 26214401 })
pure val signedBytesValues = Set(bodyBytes, { digest: "altered", length: 26214400 })
pure val decodedBytesValues = signedBytesValues
pure val activeRegistry: RS::RegistryObservation = { lookup: RS::CurrentPath, registeredId: 1, observedId: 1,
  rowActive: true, manifestActive: true, retirement: RS::NotRetired, restriction: RS::Clear, flags: RS::NotFlagged }
pure val registrationValues = Set(activeRegistry, { ...activeRegistry, rowActive: false },
  { ...activeRegistry, retirement: RS::OwnerRetired })
pure val writeRegistrationValues = Set(activeRegistry, { ...activeRegistry, observedId: 2 })
pure val committedValues = Set(true, false)
pure def alwaysInstallationFlagMatchesChange(w: Webhook): bool =
  w.installationProcessed implies (w.exists and w.firstEvent == Installation and w.install.processed.includes(w.installDelivery)
    and w.installDelivery > 0)
pure val weight_receive = 1
pure val weight_authenticate = 1
pure val weight_decode = 1
pure val weight_claim = 1
pure val weight_inspectValue = 1
pure val weight_inspectQueue = 1
pure val weight_bindReopen = 1
pure val weight_send = 1
pure val eval_witness_sometimesReopenRetained = (
  ("receive", 1, bodyBytes, true),
  ("authenticate", 1, bodyBytes, true),
  ("decode", 1, bodyBytes, true, true, reopenBody),
  ("claim", 1),
  ("inspectValue", 1, activeRegistry, activeRegistry, true),
  ("inspectQueue", 1, activeRegistry, true),
  ("bindReopen", 1, true),
  ("send", 1, QueuedAckLost))
pure val eval_witness_sometimesReleased = (
  ("receive", 1, bodyBytes, true),
  ("authenticate", 1, bodyBytes, true),
  ("decode", 1, bodyBytes, true, true, reviewBody),
  ("claim", 1),
  ("inspectValue", 1, activeRegistry, activeRegistry, true),
  ("inspectQueue", 1, activeRegistry, true),
  ("send", 1, QueuedAckLost))
pure val eval_witness_sometimesConfirmed = (
  ("receive", 1, bodyBytes, true),
  ("authenticate", 1, bodyBytes, true),
  ("decode", 1, bodyBytes, true, true, reopenBody),
  ("claim", 1),
  ("inspectValue", 1, activeRegistry, activeRegistry, true),
  ("inspectQueue", 1, activeRegistry, true),
  ("bindReopen", 1, true),
  ("confirmReopen", { source: sourceReopen, node: "node", currentRevision: "next", author: 1, itemState: OpenItem, maintainer: true, existingDebit: true, reversalOnly: false }))
pure val eval_witness_sometimesValued = (
  ("receive", 1, bodyBytes, true),
  ("authenticate", 1, bodyBytes, true),
  ("decode", 1, bodyBytes, true, true, valueBody),
  ("claim", 1),
  ("inspectValue", 1, activeRegistry, activeRegistry, true),
  ("inspectQueue", 1, activeRegistry, true),
  ("complete", 1, true))
pure val eval_witness_sometimesValuedReceiptKeptAfterFailure = (
  ("receive", 1, bodyBytes, true),
  ("authenticate", 1, bodyBytes, true),
  ("decode", 1, bodyBytes, true, true, valueBody),
  ("claim", 1),
  ("inspectValue", 1, activeRegistry, activeRegistry, true),
  ("failRouting", 1))
```

The model does not validate live D1 races, WebCrypto or GitHub receipt
truth. The [job queue](./jobQueue.md) models duplicate copies, retries and
dead letters after a send. Strict object parsing protects the durable
boundary. The exact nested-payload normalization remains adapter
conformance. Which actor may issue which `/slopbot` command belongs to the
appeal and dispute rules, which recheck the sender on consumption.
