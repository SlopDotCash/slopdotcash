# GitHub event log

Operator decision, 30 November 2026: Slopbot keeps an append-only record of
every webhook delivery it verifies for a public repository, so that a
collection can tell which pull requests and issues changed without reading
every repository again. GitHub stays the source of truth: the record is a
hint a collection checks against GitHub, never a replacement for a read
([kept node answers](../points/keptNodeAnswers.md)). The shell is
`apps/slopbot/src/events/`; the table is `github_event_log` (migration
`0208_github_event_log.sql`).

## Story: Keep a record of every GitHub event

> As the operator, I want each event GitHub sends Slopbot to be stored once,
> with the repository and the pull request or issue it is about, so that a
> collection can ask what changed since it last read.

### A verified delivery for a public repository is recorded once, whatever its registration, and a failed record never changes the webhook's answer

The webhook records a delivery right after its signature is verified and its
body decoded, before any registration lookup or routing, so an event for an
unregistered repository is recorded too. A delivery for a private
repository, or one that names no repository, is not recorded. The record is
`INSERT OR IGNORE` on the delivery id, so a delivery GitHub sends again is
stored once. Each record keeps the event name, its action, the repository's
node id and `owner/name` (lowercase) at delivery, the number of the pull
request or issue it is about (0 when it is about neither) and the node ids
of the pull request, issue, review and comment it carries. A record that
cannot be written is logged and the webhook answers as it would have.

```quint
type EventShape = { verified: bool, decoded: bool, namesRepository: bool, privateRepository: bool, deliveryId: str }
pure def recordedFor(shape: EventShape): bool =
  shape.verified and shape.decoded and shape.namesRepository and not(shape.privateRepository) and shape.deliveryId != ""
pure def recordOnce(log: List[str], shape: EventShape): List[str] =
  if (recordedFor(shape) and not(log.includes(shape.deliveryId))) log.append(shape.deliveryId) else log
pure def lawPrivateNeverRecorded(log: List[str], shape: EventShape): bool =
  shape.privateRepository implies recordOnce(log, shape) == log
pure def lawUnverifiedNeverRecorded(log: List[str], shape: EventShape): bool =
  not(shape.verified) implies recordOnce(log, shape) == log
pure def lawRedeliveryRecordedOnce(log: List[str], shape: EventShape): bool =
  recordOnce(recordOnce(log, shape), shape) == recordOnce(log, shape)
pure val shapeValues = Set({ verified: true, decoded: true, namesRepository: true, privateRepository: false, deliveryId: "d1" },
  { verified: false, decoded: true, namesRepository: true, privateRepository: false, deliveryId: "d1" },
  { verified: true, decoded: true, namesRepository: true, privateRepository: true, deliveryId: "d1" },
  { verified: true, decoded: true, namesRepository: false, privateRepository: false, deliveryId: "d2" },
  { verified: true, decoded: true, namesRepository: true, privateRepository: false, deliveryId: "" })
pure val logValues = Set(List(), List("d1"), List("d2"))
```

### The item number comes from the pull request, else the issue, the delivery carries

A `pull_request`, `pull_request_review` or `pull_request_review_comment`
delivery is about its `pull_request.number`; an `issues` or `issue_comment`
delivery is about its `issue.number`, which is also a pull request's number
when the comment is on one. Any other delivery is about no item (0).

```quint
type ItemFields = { pullNumber: int, issueNumber: int }
pure def itemNumber(carried: ItemFields): int =
  if (carried.pullNumber > 0) carried.pullNumber else if (carried.issueNumber > 0) carried.issueNumber else 0
pure def lawItemNumberPrefersPull(carried: ItemFields): bool =
  carried.pullNumber > 0 implies itemNumber(carried) == carried.pullNumber
pure def lawItemNumberNeverNegative(carried: ItemFields): bool = itemNumber(carried) >= 0
pure val carriedValues = Set({ pullNumber: 0, issueNumber: 0 }, { pullNumber: 3, issueNumber: 0 }, { pullNumber: 0, issueNumber: 5 },
  { pullNumber: 3, issueNumber: 5 }, { pullNumber: -1, issueNumber: 4 })
```

### The public page answers at most 1,000 records after a sequence, oldest first, with the newest sequence

`GET /v1/github-events?after=<n>&limit=<m>` answers the records whose
sequence is greater than `after` (0 or more), oldest first, at most `limit`
of them (1 to 1,000; 1,000 when absent), each with its sequence, event,
action, repository node id, repository, item number, node ids and time, and
the newest sequence the log holds, so a reader knows when it has read to the
end. An `after` or `limit` that is not a whole number in range answers 400.
The page carries no delivery id, sender or payload, and is never cached.

```quint
pure val maxEventPage = 1000
pure def pageSize(limit: int): int = if (limit < 1) 0 else if (limit > maxEventPage) 0 else limit
pure def validPage(after: int, limit: int): bool = after >= 0 and pageSize(limit) > 0
pure def lawPageBounded(limit: int): bool = pageSize(limit) <= maxEventPage and pageSize(limit) >= 0
pure def lawNegativeAfterRefused(after: int, limit: int): bool = after < 0 implies not(validPage(after, limit))
```
