# Trace licensing retirement records

Paid trace licensing ended by owner decision of 30 November 2026; no trace was
ever sold or exported. This unit keeps the consent records of the earlier
contracts (v2 operator decision of 22 November 2026; v3 operator decision of
23 November 2026) readable and closes them. The pinned sources are migrations
`0148_trace_licensing.sql`, `0151_trace_terms_v3.sql` and
`0212_trace_licensing_retired.sql`, `apps/contributor/src/traces/collection.vibe`,
`apps/contributor/src/traces/store.vibe` and the legacy model
`formal/models/api/api_trace_licensing.qnt`. The offer that replaced it,
double accepted-work Points for a qualifying trace, is the
[trace server](./traceServer.md) qualification, and the
[Points journal](../points/journal.md) records each doubling as a separate
accepted-work revision.

One machine instance models one contributor's account licensing setting, the
retirement of the program and two trace slots. The earlier contracts could
turn the setting on and license a finalized trace; those grants are the
history this unit starts from.

## Story: Retire paid trace licensing without rewriting its history

> As a contributor, I want every licence and licensing setting I gave under
> the earlier contracts withdrawn with a record that says the program ended,
> and never to have a trace licensed again.

### Before retirement the earlier contracts could turn the setting on and license a finalized trace

The setting could be on or off, and a finalized trace could hold a licence
with its granted event. Each such grant is recorded history.

```quint
type LicenceState = LicenceNone | LicenceActive | LicenceWithdrawn
type LicenceEventKind = NoLicenceEvent | GrantedEvent | WithdrawnEvent | RetiredEvent
type TraceRecord = { finalized: bool, licence: LicenceState, lastEvent: LicenceEventKind }
type Reply = ReplyNone | ReplyRecorded | ReplyRetired
type Licensing = { retired: bool, on: bool, closed: bool, trace1: TraceRecord, trace2: TraceRecord, retirementEvents: int, reply: Reply }
pure val emptyTrace: TraceRecord = { finalized: false, licence: LicenceNone, lastEvent: NoLicenceEvent }
pure val initial: Licensing = { retired: false, on: false, closed: false, trace1: emptyTrace, trace2: emptyTrace, retirementEvents: 0, reply: ReplyNone }
pure def traceAt(l: Licensing, slot: int): TraceRecord = if (slot == 1) l.trace1 else l.trace2
pure def withTrace(slot: int, t: TraceRecord, l: Licensing): Licensing =
  if (slot == 1) { ...l, trace1: t } else { ...l, trace2: t }
pure def licensedCount(l: Licensing): int =
  (if (l.trace1.licence == LicenceActive) 1 else 0) + (if (l.trace2.licence == LicenceActive) 1 else 0)
pure def canRecordEarlierSetting(l: Licensing): bool = not(l.retired) and not(l.closed)
pure def recordEarlierSetting(l: Licensing, turnedOn: bool): Licensing =
  val off = { ...l.trace1, licence: if (l.trace1.licence == LicenceActive) LicenceWithdrawn else l.trace1.licence,
    lastEvent: if (l.trace1.licence == LicenceActive) WithdrawnEvent else l.trace1.lastEvent }
  val off2 = { ...l.trace2, licence: if (l.trace2.licence == LicenceActive) LicenceWithdrawn else l.trace2.licence,
    lastEvent: if (l.trace2.licence == LicenceActive) WithdrawnEvent else l.trace2.lastEvent }
  if (turnedOn) { ...l, on: true, reply: ReplyRecorded } else { ...l, on: false, trace1: off, trace2: off2, reply: ReplyRecorded }
pure def canRecordEarlierGrant(l: Licensing, slot: int): bool =
  (slot == 1 or slot == 2) and not(l.retired) and l.on and not(l.closed) and traceAt(l, slot).finalized
    and traceAt(l, slot).licence != LicenceActive
pure def recordEarlierGrant(l: Licensing, slot: int): Licensing =
  { ...withTrace(slot, { ...traceAt(l, slot), licence: LicenceActive, lastEvent: GrantedEvent }, l), reply: ReplyRecorded }
pure def alwaysLicenceBacked(l: Licensing): bool =
  (l.trace1.licence == LicenceActive implies (l.trace1.lastEvent == GrantedEvent and l.trace1.finalized))
    and (l.trace2.licence == LicenceActive implies (l.trace2.lastEvent == GrantedEvent and l.trace2.finalized))
pure def alwaysLicensedNeedsConsent(l: Licensing): bool =
  licensedCount(l) > 0 implies (l.on and not(l.closed))
pure def sometimesEarlierLicence(l: Licensing): bool = not(l.retired) and l.trace1.licence == LicenceActive
```

### Retirement withdraws every active licence and setting once with a program_retired record

Retirement happens once. It turns the setting off and withdraws every active
licence, each withdrawal naming the program's end (`program_retired`), and it
writes one account record when the setting was on or a licence was active.
A trace that held no active licence keeps its history.

```quint
pure def retireTrace(t: TraceRecord): TraceRecord =
  if (t.licence == LicenceActive) { ...t, licence: LicenceWithdrawn, lastEvent: RetiredEvent } else t
pure def canRetire(l: Licensing): bool = not(l.retired)
pure def retire(l: Licensing): Licensing =
  { ...l, retired: true, on: false, trace1: retireTrace(l.trace1), trace2: retireTrace(l.trace2),
    retirementEvents: if (l.on or licensedCount(l) > 0) 1 else 0, reply: ReplyRecorded }
pure def alwaysRetiredHoldsNothing(l: Licensing): bool =
  l.retired implies (not(l.on) and licensedCount(l) == 0)
pure def alwaysRetirementRecordedOnce(l: Licensing): bool =
  l.retirementEvents <= 1 and (not(l.retired) implies l.retirementEvents == 0)
    and ((l.trace1.lastEvent == RetiredEvent or l.trace2.lastEvent == RetiredEvent) implies l.retirementEvents == 1)
pure def sometimesRetiredWithdrewLicence(l: Licensing): bool =
  l.retired and l.trace1.licence == LicenceWithdrawn and l.trace1.lastEvent == RetiredEvent
```

### After retirement nothing grants a licence or turns the setting on

Finalizing a trace never licenses it. A request to turn licensing on or off,
or to license a trace, is answered that licensing has ended and writes
nothing. Closing the account writes no licensing record.

```quint
pure def canFinalize(l: Licensing, slot: int): bool = (slot == 1 or slot == 2) and not(traceAt(l, slot).finalized)
pure def finalize(l: Licensing, slot: int): Licensing =
  { ...withTrace(slot, { ...traceAt(l, slot), finalized: true }, l), reply: ReplyNone }
pure def canRequestLicensing(l: Licensing): bool = l.retired
pure def requestLicensing(l: Licensing): Licensing = { ...l, reply: ReplyRetired }
pure def canClose(l: Licensing): bool = l.retired and not(l.closed)
pure def close(l: Licensing): Licensing = { ...l, closed: true, reply: ReplyNone }
pure def stepRetiredGrantsNothing(before: Licensing, after: Licensing): bool =
  before.retired implies (after.retired and not(after.on) and licensedCount(after) == 0
    and after.retirementEvents == before.retirementEvents
    and after.trace1.lastEvent == before.trace1.lastEvent and after.trace2.lastEvent == before.trace2.lastEvent)
pure def sometimesRetiredRequestRefused(l: Licensing): bool = l.retired and l.reply == ReplyRetired
pure def sometimesFinalizedAfterRetirement(l: Licensing): bool =
  l.retired and l.trace2.finalized and l.trace2.licence == LicenceNone
pure val slotValues = Set(1, 2)
pure val turnedOnValues = Set(true, false)
```
