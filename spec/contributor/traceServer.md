# Server-side private trace run, upload capability and progress events

PRD sections 4, 5, 9, 10 and 11, CLAUDE.md "Private traces" and "Slopbot".
This unit owns the D1 and R2 records of one authenticated contributor's
server run: `trace_runs` (states `awaiting_trace`, `trace_uploaded`,
`finalized`), `trace_upload_intents` (`expires_at`, `consumed_at`),
`trace_write_reservations` (migration 0058), `trace_objects` and
`trace_uploads` (migration 0005), `run_progress_events` (migration 0001) and
`trace_qualifications` (migration 0213).
It follows `backend/trace/handler.ts` and
`backend/trace/cloudflare-persistence.ts` in the development tree and the
legacy `api_trace`, `trace_run_creation` and `trace_event_finalization`
models. The [client retry machine](./runEvidence.md) and the
[`opened` command](./openedRun.md) observe this record only through its
replies.

One machine instance is one server run row of its owner, the immutable GitHub
actor ID that authenticated its creation. Another actor, or another create
idempotency key of the same actor, is a separate instance. Intent and event
idempotency keys are unique per actor across all of that actor's runs
(`UNIQUE (github_user_id, idempotency_key)` in migration 0001): the keys the
actor already used on its other runs reach this instance as observations of
the storage service, and reusing one here is a conflict. That this mirror
equals the union of the keys of the actor's other instances is a composition
obligation. Every environment fact (clock, participation standing, private
intake status, storage results, other runs' objects and keys) has one fixed
sender, the Slop server runtime (`serverRuntime`), a non-positive identity
that no GitHub actor and no capability holder can present; the event name
says which fact it is. The HMAC upload
capability is derived from the actor, run, intent idempotency key and digest;
this model names a capability by its intent key, and the shell proves the
derivation and hashing. Hex-format validation of digests, the `Digest:
sha-256=` header and strict JSON bounds are shell parsing obligations that run
before an event reaches this machine. No transition returns a trace body; the
read refusal for every role is `security/privacy.md` `alwaysNoTraceRead`
(composition obligation). The `trace_read_grants` table is retired: no
transition issues a grant.

## Story: Keep one permanent exact trace for a run without letting a ban or race attach new bytes

### The run, its intents, reservation, objects and events are separate records

```quint
type RunState = NoRun | AwaitingTrace | TraceUploaded | Finalized
type ContentType = TextPlain | Ndjson
type CreateRequest = { clientRun: str, project: int, repository: str, policyRevision: str,
  provider: str, model: str, client: str, clientVersion: str }
type Intent = { key: str, digest: str, size: int, contentType: ContentType, expiresAt: int, consumed: bool }
type TraceObject = { digest: str, size: int, contentType: ContentType }
type PutStage = PutReserved | PutWritten | PutAttached | PutFailed
type Put = { key: str, blob: TraceObject, authorizedAt: int, stage: PutStage }
type EventKind = RunStarted | TaskSelected | WorkStarted | Checkpoint | PullRequestOpened
  | ReviewRequested | Merged | RunCompleted | RunFailed
type EventSource = AgentSource | GitHubSource
type RunEvent = { key: str, kind: EventKind, source: EventSource, occurredAt: int, githubObject: str, body: str, recordedAt: int }
type Intake = { observed: bool, enabled: bool, verifiedAt: int }
type Reply = ReplyNone | ReplyCreated | ReplyExisting | ReplyRenewed | ReplyConflict | ReplyNotFound
  | ReplyBanned | ReplyFinalized | ReplyTraceConflict | ReplyInvalid | ReplyCapabilityGone
  | ReplyIntakeUnavailable | ReplyIntentMismatch | ReplyObjectConflict | ReplyTraceRequired | ReplyStorageFailed
type KeyKind = IntentKey | EventKey
type TraceServer = { owner: int, now: int, banned: bool, standingEpoch: int, intake: Intake, createKey: str,
  request: CreateRequest, state: RunState, intents: List[Intent], reservation: List[TraceObject],
  objects: List[TraceObject], attached: str, finalizedAt: int, puts: List[Put], events: List[RunEvent],
  otherRunIntentKeys: List[str], otherRunEventKeys: List[str], reply: Reply }
pure val maxTraceBytes = 8388608
pure val intentLifetime = 300
pure val eventClockSkew = 300
pure val intakeMaxAge = 86400
pure val intakeClockSkew = 300
pure val serverRuntime = -1
pure val noRequest: CreateRequest = { clientRun: "", project: 0, repository: "", policyRevision: "",
  provider: "", model: "", client: "", clientVersion: "" }
pure val noIntent: Intent = { key: "", digest: "", size: 0, contentType: TextPlain, expiresAt: 0, consumed: false }
pure val noObject: TraceObject = { digest: "", size: 0, contentType: TextPlain }
pure val noPut: Put = { key: "", blob: noObject, authorizedAt: 0, stage: PutFailed }
pure val initial: TraceServer = { owner: 1, now: 0, banned: false, standingEpoch: 0,
  intake: { observed: false, enabled: false, verifiedAt: 0 }, createKey: "", request: noRequest,
  state: NoRun, intents: List(), reservation: List(), objects: List(), attached: "", finalizedAt: 0,
  puts: List(), events: List(), otherRunIntentKeys: List(), otherRunEventKeys: List(), reply: ReplyNone }
pure def alwaysRunRow(s: TraceServer): bool = ((s.state == NoRun) iff (s.createKey == ""))
  and ((s.intents.length() > 0 or s.puts.length() > 0 or s.events.length() > 0) implies s.createKey != "")
pure def alwaysAttachedState(s: TraceServer): bool =
  ((s.state == TraceUploaded or s.state == Finalized) iff (s.attached != ""))
  and (s.state == Finalized implies s.finalizedAt >= 0 and s.finalizedAt <= s.now)
```

### The clock, private-intake observation and ban state come from their owning services

The hourly identity Worker job, through the server runtime, renews the private-intake
observation (`private_intake_status`): a verified enabled status no older than
24 hours. The server accepts a verification time at most five minutes in the
future (clock skew, `cloudflare-persistence.ts` `age < -300000`). Missing,
disabled, stale or further-future status refuses only the byte upload.
The participation standing is the composed fact of the
[access area](../backend/access.md): an account is banned while any
per-enforcement ban lacks its reinstatement. Only the server runtime mirrors
that fact, for this run's owner and with a
strictly increasing observation epoch, so a delayed or replayed observation
cannot undo a later ban. No other transition changes the standing. The shell
evaluates it inside the same D1 statement as each write (`NOT EXISTS
(PARTICIPATION_BAN_QUERY)`), so a ban that lands between two requests refuses
the second; that the mirror equals the access fact is a composition
obligation.

```quint
pure def intakeFresh(s: TraceServer): bool = s.intake.observed and s.intake.enabled
  and s.intake.verifiedAt <= s.now + intakeClockSkew and s.now - s.intake.verifiedAt <= intakeMaxAge
pure def canObserveTime(s: TraceServer, by: int, t: int): bool = by == serverRuntime and t >= s.now and t <= 9007199254740000
pure def observeTime(s: TraceServer, by: int, t: int): TraceServer = { ...s, now: t, reply: ReplyNone }
pure def canRenewIntake(s: TraceServer, by: int, verifiedAt: int): bool = by == serverRuntime
  and verifiedAt >= 0 and verifiedAt <= s.now + intakeClockSkew and verifiedAt >= s.intake.verifiedAt
pure def renewIntake(s: TraceServer, by: int, intakeEnabled: bool, verifiedAt: int): TraceServer =
  { ...s, intake: { observed: true, enabled: intakeEnabled, verifiedAt: verifiedAt }, reply: ReplyNone }
pure def canObserveStanding(s: TraceServer, by: int, actor: int, epoch: int): bool =
  by == serverRuntime and actor == s.owner and epoch > s.standingEpoch
pure def observeStanding(s: TraceServer, by: int, actor: int, epoch: int, banned: bool): TraceServer =
  { ...s, banned: banned, standingEpoch: epoch, reply: ReplyNone }
pure def alwaysIntakeWithinSkew(s: TraceServer): bool = s.now >= 0 and s.intake.verifiedAt >= 0
  and s.intake.verifiedAt <= s.now + intakeClockSkew and s.standingEpoch >= 0
pure def stepClockMonotone(before: TraceServer, after: TraceServer): bool = before.now <= after.now
pure def stepStandingOnlyFromService(before: TraceServer, via: str, after: TraceServer): bool =
  before.standingEpoch <= after.standingEpoch
    and ((before.banned != after.banned or before.standingEpoch != after.standingEpoch) implies via == "observeStanding")
```

### Run creation is keyed by the authenticated actor and idempotency key

A ban refuses before lookup. A retry with the same key and the same complete
request returns the existing row; a different request under that key is an
idempotency conflict and never changes the row.

```quint
pure def validRequest(r: CreateRequest): bool = r.clientRun != "" and r.project > 0 and r.repository != ""
  and r.policyRevision != "" and r.provider != "" and r.model != "" and r.client != "" and r.clientVersion != ""
pure def canCreateRun(s: TraceServer, by: int, key: str, request: CreateRequest): bool =
  by == s.owner and key != "" and validRequest(request) and (s.createKey == "" or s.createKey == key)
pure def createRun(s: TraceServer, by: int, key: str, request: CreateRequest): TraceServer =
  if (s.banned) { ...s, reply: ReplyBanned }
  else if (s.createKey == "") { ...s, createKey: key, request: request, state: AwaitingTrace, reply: ReplyCreated }
  else if (s.request == request) { ...s, reply: ReplyExisting }
  else { ...s, reply: ReplyConflict }
pure def stepRequestImmutable(before: TraceServer, after: TraceServer): bool =
  before.createKey != "" implies after.createKey == before.createKey and after.request == before.request
```

### An upload intent is a five-minute one-time capability that only its exact retry renews

Intent creation checks the owner, the non-finalized run and a compatible
attached digest. The size is 1 to 8 MiB. Repeating the exact request returns
the same intent; an expired, unconsumed intent is renewed for five minutes. A
consumed intent stays consumed. A mismatched retry is a conflict.

```quint
pure def keyed(s: TraceServer, key: str): List[Intent] = s.intents.select(i => i.key == key)
pure def owns(s: TraceServer, by: int): bool = by == s.owner and s.state != NoRun
pure def canCreateIntent(s: TraceServer, by: int, key: str, digest: str): bool = key != "" and digest != ""
pure def createIntent(s: TraceServer, by: int, key: str, digest: str, byteCount: int, contentType: ContentType): TraceServer =
  val found = keyed(s, key)
  val prior = found.nthOr(0, noIntent)
  if (s.banned) { ...s, reply: ReplyBanned }
  else if (not(owns(s, by))) { ...s, reply: ReplyNotFound }
  else if (s.otherRunIntentKeys.includes(key)) { ...s, reply: ReplyConflict }
  else if (s.state == Finalized) { ...s, reply: ReplyFinalized }
  else if (s.attached != "" and s.attached != digest) { ...s, reply: ReplyTraceConflict }
  else if (byteCount < 1 or byteCount > maxTraceBytes) { ...s, reply: ReplyInvalid }
  else if (not(s.intents.some(i => i.key == key)))
    { ...s, intents: s.intents.append({ key: key, digest: digest, size: byteCount, contentType: contentType,
        expiresAt: s.now + intentLifetime, consumed: false }), reply: ReplyCreated }
  else if (prior.digest != digest or prior.size != byteCount or prior.contentType != contentType) { ...s, reply: ReplyConflict }
  else if (not(prior.consumed) and prior.expiresAt <= s.now)
    { ...s, intents: s.intents.listMap(i => if (i.key == key and not(i.consumed)) { ...i, expiresAt: s.now + intentLifetime } else i),
      reply: ReplyRenewed }
  else { ...s, reply: ReplyExisting }
pure def alwaysIntentsBounded(s: TraceServer): bool = s.intents.every(i => i.key != "" and i.digest != ""
  and 1 <= i.size and i.size <= maxTraceBytes and i.expiresAt <= s.now + intentLifetime
  and s.intents.every(j => j.key == i.key implies j == i))
pure def alwaysConsumedAttached(s: TraceServer): bool = s.intents.every(i => i.consumed implies i.digest == s.attached)
pure def stepConsumedStaysConsumed(before: TraceServer, after: TraceServer): bool =
  before.intents.every(i => i.consumed implies after.intents.includes(i))
```

### A capability upload reserves one permanent object before writing and attaches only while still allowed

The capability PUT is not bearer-authenticated. It needs a live intent, the
owner's clear standing, fresh private intake, and the exact intent content
type, size and digest. Existing content-addressed object metadata must match.
Before any write, D1 reserves exactly one non-empty-digest object for the run; the reservation
is permanent, even when storage or attachment fails, and a different digest
then needs a new run. Attachment consumes the intent atomically, measured at
the request's authorization time, and rechecks the ban, the finalized state
and the attached digest. Bytes written under a reservation made before a ban
stay unattached.

```quint
pure def canBeginPut(s: TraceServer, key: str, digest: str): bool = key != "" and digest != ""
pure def beginPut(s: TraceServer, key: str, digest: str, byteCount: int, contentType: ContentType): TraceServer =
  val live = s.intents.select(i => i.key == key and not(i.consumed) and i.expiresAt > s.now)
  val intent = live.nthOr(0, noIntent)
  val blob = { digest: digest, size: byteCount, contentType: contentType }
  if (live.length() == 0) { ...s, reply: ReplyCapabilityGone }
  else if (s.banned) { ...s, reply: ReplyBanned }
  else if (not(intakeFresh(s))) { ...s, reply: ReplyIntakeUnavailable }
  else if (contentType != intent.contentType or byteCount != intent.size or digest != intent.digest) { ...s, reply: ReplyIntentMismatch }
  else if (s.objects.some(o => o.digest == digest and o != blob)) { ...s, reply: ReplyObjectConflict }
  else if (s.state == Finalized) { ...s, reply: ReplyFinalized }
  else if (s.attached != "" and s.attached != digest) { ...s, reply: ReplyTraceConflict }
  else if (s.reservation.length() > 0 and s.reservation.nthOr(0, noObject) != blob) { ...s, reply: ReplyTraceConflict }
  else { ...s, reservation: List(blob),
    puts: s.puts.append({ key: key, blob: blob, authorizedAt: s.now, stage: PutReserved }), reply: ReplyNone }
pure def reservedPut(s: TraceServer, key: str): bool = s.puts.some(p => p.key == key and p.stage == PutReserved)
pure def canWriteBytes(s: TraceServer, by: int, key: str): bool = by == serverRuntime and reservedPut(s, key)
pure def writeBytes(s: TraceServer, by: int, key: str, succeeds: bool): TraceServer =
  val p = s.puts.select(x => x.key == key and x.stage == PutReserved).nthOr(0, noPut)
  val conflicting = s.objects.some(o => o.digest == p.blob.digest and o != p.blob)
  if (succeeds and not(conflicting))
    { ...s, objects: if (s.objects.includes(p.blob)) s.objects else s.objects.append(p.blob),
      puts: s.puts.listMap(x => if (x.key == key and x.stage == PutReserved) { ...x, stage: PutWritten } else x),
      reply: ReplyNone }
  else { ...s, puts: s.puts.listMap(x => if (x.key == key and x.stage == PutReserved) { ...x, stage: PutFailed } else x),
    reply: ReplyStorageFailed }
pure def writtenPut(s: TraceServer, key: str): bool = s.puts.some(p => p.key == key and p.stage == PutWritten)
pure def canAttachPut(s: TraceServer, key: str): bool = writtenPut(s, key)
pure def attachPut(s: TraceServer, key: str): TraceServer =
  val p = s.puts.select(x => x.key == key and x.stage == PutWritten).nthOr(0, noPut)
  val live = s.intents.some(i => i.key == key and not(i.consumed) and i.expiresAt > p.authorizedAt
    and i.digest == p.blob.digest and i.size == p.blob.size and i.contentType == p.blob.contentType)
  val failed = s.puts.listMap(x => if (x.key == key and x.stage == PutWritten) { ...x, stage: PutFailed } else x)
  if (s.banned) { ...s, puts: failed, reply: ReplyBanned }
  else if (not(live) or s.state == Finalized or (s.attached != "" and s.attached != p.blob.digest))
    { ...s, puts: failed, reply: ReplyConflict }
  else { ...s, intents: s.intents.listMap(i => if (i.key == key and not(i.consumed)) { ...i, consumed: true } else i),
    attached: p.blob.digest, state: TraceUploaded,
    puts: s.puts.listMap(x => if (x.key == key and x.stage == PutWritten) { ...x, stage: PutAttached } else x),
    reply: ReplyCreated }
pure def canObserveForeignObject(s: TraceServer, by: int, blob: TraceObject): bool =
  by == serverRuntime and blob.digest != "" and not(s.objects.some(o => o.digest == blob.digest))
pure def observeForeignObject(s: TraceServer, by: int, blob: TraceObject): TraceServer =
  { ...s, objects: s.objects.append(blob), reply: ReplyNone }
pure def canObserveOtherRunKey(s: TraceServer, by: int, keyKind: KeyKind, key: str): bool = by == serverRuntime and key != ""
  and (if (keyKind == IntentKey) not(s.intents.some(i => i.key == key)) and not(s.otherRunIntentKeys.includes(key))
       else not(s.events.some(e => e.key == key)) and not(s.otherRunEventKeys.includes(key)))
pure def observeOtherRunKey(s: TraceServer, by: int, keyKind: KeyKind, key: str): TraceServer =
  if (keyKind == IntentKey) { ...s, otherRunIntentKeys: s.otherRunIntentKeys.append(key), reply: ReplyNone }
  else { ...s, otherRunEventKeys: s.otherRunEventKeys.append(key), reply: ReplyNone }
pure def alwaysActorKeysDisjoint(s: TraceServer): bool =
  s.intents.every(i => not(s.otherRunIntentKeys.includes(i.key))) and s.events.every(e => not(s.otherRunEventKeys.includes(e.key)))
pure def stepOtherRunKeysPermanent(before: TraceServer, after: TraceServer): bool =
  before.otherRunIntentKeys.every(k => after.otherRunIntentKeys.includes(k))
    and before.otherRunEventKeys.every(k => after.otherRunEventKeys.includes(k))
pure def alwaysOneReservation(s: TraceServer): bool = s.reservation.length() <= 1
  and s.reservation.every(o => o.digest != "")
  and s.puts.every(p => s.reservation.length() == 1 and s.reservation.nthOr(0, noObject) == p.blob)
pure def alwaysAttachedObject(s: TraceServer): bool = s.attached != "" implies
  s.objects.some(o => o.digest == s.attached) and s.reservation.length() == 1
    and s.reservation.nthOr(0, noObject).digest == s.attached
pure def alwaysWrittenStored(s: TraceServer): bool =
  s.puts.every(p => (p.stage == PutWritten or p.stage == PutAttached) implies s.objects.includes(p.blob))
pure def alwaysContentAddressed(s: TraceServer): bool =
  s.objects.every(o => o.digest != "" and s.objects.every(x => x.digest == o.digest implies x == o))
pure def stepReservationPermanent(before: TraceServer, after: TraceServer): bool =
  before.reservation.length() > 0 implies after.reservation == before.reservation
pure def stepObjectsPermanent(before: TraceServer, after: TraceServer): bool =
  before.objects.every(o => after.objects.includes(o))
pure def stepAttachedImmutable(before: TraceServer, after: TraceServer): bool =
  before.attached != "" implies after.attached == before.attached
```

### A reserved upload is eventually stored or failed, and a stored one attached or failed

The storage service always answers a reserved write, with success or
failure, and the capability request then attaches or fails it. Under that
fairness every pending upload settles.

```quint
pure def pendingPut(s: TraceServer): bool = s.puts.some(p => p.stage == PutReserved or p.stage == PutWritten)
pure def leadsToPutSettled(s: TraceServer, later: TraceServer): bool = pendingPut(s) implies not(pendingPut(later))
pure val fair_writeBytes = "weak"
pure val fair_attachPut = "weak"
```

### Finalization needs an attached trace and freezes the run

Finalization of an already finalized run keeps its first time.

```quint
pure def canFinalize(s: TraceServer, by: int, key: str): bool = key != ""
pure def finalize(s: TraceServer, by: int, key: str): TraceServer =
  if (s.banned) { ...s, reply: ReplyBanned }
  else if (not(owns(s, by))) { ...s, reply: ReplyNotFound }
  else if (s.attached == "") { ...s, reply: ReplyTraceRequired }
  else if (s.state == Finalized) { ...s, reply: ReplyExisting }
  else { ...s, state: Finalized, finalizedAt: s.now, reply: ReplyCreated }
pure def stepFinalizedFrozen(before: TraceServer, after: TraceServer): bool = before.state == Finalized implies
  after.state == Finalized and after.finalizedAt == before.finalizedAt and after.events == before.events
    and after.intents == before.intents and after.attached == before.attached
```

### Progress events are the owner's agent-source records, idempotent by key and refused once finalized

The contributor route accepts only `source: agent` and refuses an event more
than five minutes in the future. No write path for a GitHub-source progress
event exists, so every recorded event is an agent event; what GitHub says of
the pull request is the separate outcome record below. A retry with the same
key and body returns the same event; a different body under that key is a
conflict. The body is the kind, the pull request node and `body`, which the
shell writes from the event time to the millisecond, the pull request URL and
the head commit, so changing, adding or removing any of them under the same
key is a conflict too.

```quint
pure def canAppendEvent(s: TraceServer, by: int, key: str, occurredAt: int): bool = key != "" and occurredAt >= 0
pure def appendEvent(s: TraceServer, by: int, key: str, kind: EventKind, source: EventSource, occurredAt: int, githubObject: str, body: str): TraceServer =
  val found = s.events.select(e => e.key == key)
  val prior = found.nthOr(0, { key: "", kind: RunStarted, source: AgentSource, occurredAt: 0, githubObject: "", body: "", recordedAt: 0 })
  if (s.banned) { ...s, reply: ReplyBanned }
  else if (not(owns(s, by))) { ...s, reply: ReplyNotFound }
  else if (s.state == Finalized) { ...s, reply: ReplyFinalized }
  else if (source != AgentSource or occurredAt > s.now + eventClockSkew) { ...s, reply: ReplyInvalid }
  else if (s.otherRunEventKeys.includes(key)) { ...s, reply: ReplyConflict }
  else if (s.events.some(e => e.key == key))
    { ...s, reply: if (prior.kind == kind and prior.occurredAt == occurredAt and prior.githubObject == githubObject
        and prior.body == body) ReplyExisting else ReplyConflict }
  else { ...s, events: s.events.append({ key: key, kind: kind, source: source, occurredAt: occurredAt,
      githubObject: githubObject, body: body, recordedAt: s.now }), reply: ReplyCreated }
pure def alwaysAgentEvents(s: TraceServer): bool = s.events.every(e => e.source == AgentSource and e.key != ""
  and e.occurredAt <= e.recordedAt + eventClockSkew and e.recordedAt <= s.now
  and s.events.every(x => x.key == e.key implies x == e))
pure def stepEventsAppendOnly(before: TraceServer, after: TraceServer): bool =
  before.events.length() <= after.events.length() and before.events.every(e => after.events.includes(e))
```

### A banned owner starts nothing new and a different actor changes nothing

```quint
pure def stepBannedAddsNothing(before: TraceServer, after: TraceServer): bool = (before.banned and after.banned) implies
  after.createKey == before.createKey and after.intents == before.intents and after.reservation == before.reservation
    and after.attached == before.attached and after.state == before.state and after.events == before.events
pure def lawOtherActorAddsNoIntent(s: TraceServer, actor: int, key: str, digest: str, byteCount: int, contentType: ContentType): bool =
  actor != s.owner implies createIntent(s, actor, key, digest, byteCount, contentType).intents == s.intents
pure def lawOtherActorAddsNoEvent(s: TraceServer, actor: int, key: str, kind: EventKind, source: EventSource, occurredAt: int, githubObject: str, body: str): bool =
  actor != s.owner implies appendEvent(s, actor, key, kind, source, occurredAt, githubObject, body).events == s.events
pure def lawOtherActorCannotFinalize(s: TraceServer, actor: int, key: str): bool =
  actor != s.owner implies finalize(s, actor, key).state == s.state
```

### The author's own pull_request_opened event is the only closure run evidence

Automatic closure requires a run its author created through their own
authenticated session for this project's repository, with a
`pull_request_opened` event naming the exact pull request node. A copied
marker, receipt or footer cannot produce this record. Repository aliases come
from the registry and are a shell lookup.

```quint
pure def recordedSkillRun(s: TraceServer, author: int, project: int, repository: str, prNode: str): bool =
  s.owner == author and s.state != NoRun and s.request.project == project and s.request.repository == repository
    and prNode != "" and s.events.some(e => e.kind == PullRequestOpened and e.source == AgentSource and e.githubObject == prNode)
pure def consistentRun(s: TraceServer): bool = alwaysRunRow(s) and alwaysAttachedState(s) and alwaysIntakeWithinSkew(s)
  and alwaysIntentsBounded(s) and alwaysConsumedAttached(s) and alwaysOneReservation(s) and alwaysAttachedObject(s)
  and alwaysWrittenStored(s) and alwaysContentAddressed(s) and alwaysAgentEvents(s) and alwaysActorKeysDisjoint(s)
  and s.owner > 0
pure def sometimesCrossRunKeyConflict(s: TraceServer): bool = s.reply == ReplyConflict and s.otherRunIntentKeys.length() > 0
  and s.intents.length() == 0
pure def sometimesUnbannedByLaterEpoch(s: TraceServer): bool = not(s.banned) and s.standingEpoch >= 2
pure def sometimesOpenedRecorded(s: TraceServer): bool = s.events.some(e => e.kind == PullRequestOpened and e.githubObject != "")
pure def sometimesFinalized(s: TraceServer): bool = s.state == Finalized
pure def sometimesRenewed(s: TraceServer): bool = s.reply == ReplyRenewed
pure def sometimesConsumedCapabilityRefused(s: TraceServer): bool = s.reply == ReplyCapabilityGone and s.intents.some(i => i.consumed)
pure def sometimesReservedUnattachedAfterBan(s: TraceServer): bool = s.banned and s.reservation.length() == 1 and s.attached == ""
pure def sometimesIntakeRefused(s: TraceServer): bool = s.reply == ReplyIntakeUnavailable
pure def sometimesCompetingDigestRefused(s: TraceServer): bool = s.reply == ReplyTraceConflict and s.reservation.length() == 1
pure def sometimesStorageFailedReservationKept(s: TraceServer): bool = s.reply == ReplyStorageFailed and s.reservation.length() == 1 and s.attached == ""
pure def sometimesTraceRequired(s: TraceServer): bool = s.reply == ReplyTraceRequired
pure def sometimesFinalizedRefusesEvent(s: TraceServer): bool = s.state == Finalized and s.reply == ReplyFinalized
pure def sometimesCreateConflict(s: TraceServer): bool = s.reply == ReplyConflict and s.state == AwaitingTrace
pure def sometimesEventBodyConflict(s: TraceServer): bool = s.reply == ReplyConflict and s.otherRunEventKeys.length() == 0
  and s.intents.length() == 0 and s.events.some(e => e.body != "")
pure def sometimesBannedCreate(s: TraceServer): bool = s.reply == ReplyBanned and s.state == NoRun
```

### A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check

Owner decision, 30 November 2026: paid trace licensing ended and a qualifying
trace doubles its author's own accepted-work Points for the merged pull
request from reward month 2026-12 (PRD sections 7 and 8). This unit records
the qualification; the Points collection reads the whole feed and the
[Points journal](../points/journal.md) records each doubling as a separate
accepted-work revision. Scoring binds a qualification to a merged pull
request only through the run's own `pull_request_opened` record for that
exact node and the pull request author's immutable GitHub user ID, so a
session record alone, however it was written, doubles nothing. Scoring also
binds the session's recorded end commit to that pull request's head commit
and the session's start and end to the run's creation and the merge, so a
session written for other work, or outside the run's lifetime, doubles
nothing either; a qualification recorded before the end commit and session
times were kept binds under the earlier conditions alone. Right
after a finalization succeeds, and on a finalize retry while none is
recorded, the service reads the attached object inside the Worker once and
checks its structure: a `slop-session-v1` session record of a published
`slop-session-cleaner` version, naming the run's provider, model, client and
repository, with start and end times in order and the end no later than five
minutes after finalization, a 40- or 64-character end commit, and at least
one assistant event and one tool call. It appends the outcome, the validator
version, a reason code, the time of the check and the session's end commit
and start and end times to `trace_qualifications`
(migrations `0213` and `0238`), bound to the finalized run and digest. A failed read
records nothing. The body never leaves the Worker; `security/privacy.md`
`alwaysNoTraceRead` still holds. The record is prepared on the contributor's
machine, so the check is structural only. A trace qualifies the merged pull
request for its author only when it was uploaded under `private-trace-v4`
(earlier versions keep their terms, which never change Points), the run is
the author's own for that project and repository, it was finalized at or
before the merge, its agent `pull_request_opened` events name exactly that
one pull request, the structural check passed and no earlier finalized run
holds the same digest (a cross-run fact the shell reads). The public
qualification feed (`GET /api/v1/trace-qualifications`) lists only qualifying
runs of open, unbanned accounts, with run, author, project, repository, pull
request node, digest, finalization time, terms version, doubling status, the
session's end commit and start and end times and the run's creation time,
in the order the checks were
recorded, so a reader that keeps its cursor misses no later check.

```quint
pure def openedNodes(s: TraceServer): Set[str] =
  s.events.foldl(Set(), (acc, e) => if (e.kind == PullRequestOpened and e.source == AgentSource and e.githubObject != "") acc.union(Set(e.githubObject)) else acc)
pure def qualifyingTrace(s: TraceServer, author: int, project: int, repository: str, prNode: str, mergedAt: int,
  versionFour: bool, structural: bool, firstDigest: bool): bool =
  recordedSkillRun(s, author, project, repository, prNode) and s.state == Finalized and s.attached != ""
    and s.finalizedAt <= mergedAt and openedNodes(s).subseteq(Set(prNode)) and Set(prNode).subseteq(openedNodes(s)) and versionFour and structural and firstDigest
pure def sometimesSingleOpenedFinalized(s: TraceServer): bool = s.state == Finalized and openedNodes(s).size() == 1
```

### A pull request's merge or close reaches the runs that opened it from GitHub, never from the agent

Slopbot's verified GitHub webhook delivery of a `pull_request` `closed` or
`reopened` action is the only writer, through the server runtime. It records
what GitHub says: merged, with the merge time and merge commit; closed
without merge, with the close time; or reopened, with the update time. The
record goes to `trace_pull_request_outcomes` (migration `0228`) on every run
of the pull request's author whose agent `pull_request_opened` event names
that exact pull request node, append-only and idempotent per run, node,
outcome and time. It is not a progress event: it usually arrives after
finalization, which freezes the events, and it changes neither the run nor
its qualification, since the Points collection reads the merge from GitHub
itself. A delivery whose record fails to write keeps its webhook answer. The
contributor route writes none. A merged pull request cannot reopen, so once a
merge is recorded the run shows it; otherwise the run shows the latest close
or reopen by GitHub's time, and a reopened pull request shows no outcome. The
pull request a run shows is the one named by its latest agent
`pull_request_opened` event, so its link and its outcome are the same pull
request. The contributor's own trace listing (`GET /api/v1/traces/me`) shows
the outcome, its time and the merge commit, and the operator inventory of
finalized runs carries the same with the pull request's node. Only
deliveries received after the record began write one, so a run whose pull
request concluded earlier shows that no outcome is recorded, never that none
happened.

```quint
type OutcomeKind = OutcomeMerged | OutcomeClosed | OutcomeReopened
type PullOutcome = { node: str, kind: OutcomeKind, occurredAt: int, mergeCommit: str }
pure val noOutcome: PullOutcome = { node: "", kind: OutcomeReopened, occurredAt: -1, mergeCommit: "" }
pure def wellFormedOutcome(o: PullOutcome): bool = o.node != "" and o.occurredAt >= 0
  and ((o.kind == OutcomeMerged) iff (o.mergeCommit != ""))
pure def outcomeRecordable(s: TraceServer, by: int, author: int, o: PullOutcome): bool =
  by == serverRuntime and author == s.owner and s.state != NoRun and wellFormedOutcome(o) and openedNodes(s).contains(o.node)
pure def nextShown(shown: PullOutcome, o: PullOutcome): PullOutcome =
  if (shown.kind == OutcomeMerged) shown
  else if (o.kind == OutcomeMerged or o.occurredAt >= shown.occurredAt) o
  else shown
pure def shownOutcome(recorded: List[PullOutcome]): PullOutcome =
  recorded.foldl(noOutcome, (shown, o) => nextShown(shown, o))
pure def lawOnlyRuntimeRecordsOutcome(s: TraceServer, by: int, author: int, o: PullOutcome): bool =
  by != serverRuntime implies not(outcomeRecordable(s, by, author, o))
pure def lawOtherAuthorRecordsNoOutcome(s: TraceServer, by: int, author: int, o: PullOutcome): bool =
  author != s.owner implies not(outcomeRecordable(s, by, author, o))
pure def lawUnopenedNodeRecordsNoOutcome(s: TraceServer, by: int, author: int, o: PullOutcome): bool =
  not(openedNodes(s).contains(o.node)) implies not(outcomeRecordable(s, by, author, o))
pure def lawMergeStaysShown(shown: PullOutcome, o: PullOutcome): bool =
  shown.kind == OutcomeMerged implies nextShown(shown, o) == shown
pure def lawMergeIsShown(shown: PullOutcome, o: PullOutcome): bool =
  o.kind == OutcomeMerged implies nextShown(shown, o).kind == OutcomeMerged
```

### Simulation samples cover both actors, both keys, both digests and the boundaries

These input sets bound simulation only.

```quint
pure val byValues = Set(1, serverRuntime)
pure val actorValues = Set(1, 2)
pure val epochValues = Set(1, 2)
pure val keyValues = Set("k1", "k2")
pure val digestValues = Set("d1", "d2")
pure val byteCountValues = Set(0, 2)
pure val tValues = Set(0, 1, 301, 90000)
pure val verifiedAtValues = Set(0, 700)
pure val occurredAtValues = Set(0, 1000)
pure val githubObjectValues = Set("", "PR_a")
pure val bodyValues = Set("", "b1")
pure val requestA: CreateRequest = { clientRun: "run-a", project: 1, repository: "o/r", policyRevision: "rev",
  provider: "p", model: "m", client: "c", clientVersion: "1" }
pure val requestValues = Set(requestA, { ...requestA, clientRun: "run-b" })
pure val runningState: TraceServer = { ...initial, createKey: "k1", request: requestA, state: AwaitingTrace,
  intents: List({ key: "k1", digest: "d1", size: 2, contentType: Ndjson, expiresAt: 300, consumed: false }) }
pure val sValues = Set(initial, runningState, { ...runningState, banned: true },
  { ...runningState, state: TraceUploaded, attached: "d1", reservation: List({ digest: "d1", size: 2, contentType: Ndjson }),
    objects: List({ digest: "d1", size: 2, contentType: Ndjson }),
    events: List({ key: "e1", kind: PullRequestOpened, source: AgentSource, occurredAt: 0, githubObject: "PR_a", body: "b1", recordedAt: 0 }) })
pure val authorValues = Set(1, 2)
pure val projectValues = Set(1, 2)
pure val repositoryValues = Set("o/r", "x/y")
pure val prNodeValues = Set("", "PR_a")
pure val blobValues = Set({ digest: "d1", size: 2, contentType: Ndjson })
pure val oValues = Set(noOutcome, { node: "PR_a", kind: OutcomeMerged, occurredAt: 5, mergeCommit: "c1" },
  { node: "PR_a", kind: OutcomeClosed, occurredAt: 3, mergeCommit: "" }, { node: "PR_b", kind: OutcomeReopened, occurredAt: 7, mergeCommit: "" })
pure val shownValues = oValues
pure val weight_createRun = 6
pure val weight_createIntent = 8
pure val weight_beginPut = 10
pure val weight_writeBytes = 8
pure val weight_attachPut = 8
pure val weight_renewIntake = 6
pure val weight_observeStanding = 1
pure val weight_observeOtherRunKey = 2
pure val weight_finalize = 6
pure val weight_appendEvent = 8
pure val eval_witness_sometimesEventBodyConflict = (("createRun", 1, "k1", requestA),
  ("appendEvent", 1, "e1", PullRequestOpened, AgentSource, 0, "PR_a", "b1"),
  ("appendEvent", 1, "e1", PullRequestOpened, AgentSource, 0, "PR_a", ""))
```
