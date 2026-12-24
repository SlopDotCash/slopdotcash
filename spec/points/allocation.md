# Implementation Points allocation

This library formalizes PRD section 7's 13 November 2026 line-weight decision.
Recipients are immutable actor IDs associated with unique accepted non-merge
commits. The source adapter must exclude synchronization merges and already
credited work, verify retained copies, and obtain complete line evidence.
The returned allocation contains whole Points. Ties use increasing actor ID.
An actor number in the Points model is the rank of the actor's GitHub node ID
in code-unit order among the node IDs of the journal scope the adapter
interns, so the smaller number is the node ID that sorts first, as
`shareImplementationPoints` sorts them; numbering actors any other way is
outside this model.

## Story: Divide one work unit's fixed value between its implementation authors

Changing recipients never increases the work unit's value. Complete zero-line
changes use equal weights. Missing line evidence holds a multiple-recipient
allocation. A sole verified author receives the entire score.

### Eligible recipients have unique positive actor IDs and nonnegative line evidence, complete when there are several

Each recipient has a positive actor ID that appears once and a nonnegative
line count. Several recipients need complete line evidence; a sole recipient
does not. The work unit is worth at least 10 Points, and its source is not
frozen.

```quint
type Recipient = { actor: int, lines: int }
type PointShare = { actor: int, points: int }
pure def validRecipients(recipients: List[Recipient]): bool =
  recipients.length() > 0 and recipients.every(r => r.actor > 0 and r.lines >= 0 and
    recipients.select(other => other.actor == r.actor).length() == 1)
pure def eligibleAllocation(total: int, recipients: List[Recipient], completeLines: bool, frozen: bool): bool =
  total >= 10 and validRecipients(recipients) and not(frozen) and
  (recipients.length() == 1 or completeLines)
pure def lineTotal(recipients: List[Recipient]): int = recipients.foldl(0, (acc, r) => acc + r.lines)
pure def allocationWeight(r: Recipient, recipients: List[Recipient]): int =
  if (lineTotal(recipients) == 0) 1 else r.lines
pure def weightTotal(recipients: List[Recipient]): int =
  if (lineTotal(recipients) == 0) recipients.length() else lineTotal(recipients)
```

### Largest remainder preserves the fixed pool and resolves equal remainders by actor ID

Only the remaining whole Points follow remainder order. A zero-line recipient
receives no Points when another recipient has positive lines. Equal
remainders go to the recipient whose GitHub node ID comes first in code-unit
order, which is the smaller actor number the caller assigned.

```quint
pure def floorShare(total: int, r: Recipient, recipients: List[Recipient]): int = {
  val denominator = weightTotal(recipients)
  if (denominator > 0) total * allocationWeight(r, recipients) / denominator else 0
}
pure def pointRemainder(total: int, r: Recipient, recipients: List[Recipient]): int = {
  val denominator = weightTotal(recipients)
  if (denominator > 0) total * allocationWeight(r, recipients) % denominator else 0
}
pure def floorTotal(total: int, recipients: List[Recipient]): int =
  recipients.foldl(0, (acc, r) => acc + floorShare(total, r, recipients))
pure def remainderRank(total: int, r: Recipient, recipients: List[Recipient]): int =
  recipients.select(other => pointRemainder(total, other, recipients) > pointRemainder(total, r, recipients) or
    (pointRemainder(total, other, recipients) == pointRemainder(total, r, recipients) and other.actor < r.actor)).length()
pure def allocatePoints(total: int, recipients: List[Recipient]): List[PointShare] =
  recipients.listMap(r => { actor: r.actor, points: floorShare(total, r, recipients) +
    (if (remainderRank(total, r, recipients) < total - floorTotal(total, recipients)) 1 else 0) })
pure def pointTotal(shares: List[PointShare]): int = shares.foldl(0, (acc, share) => acc + share.points)
pure def lawSingleRecipient(total: int, actor: int, lines: int): bool =
  (total >= 0 and actor > 0 and lines >= 0) implies
  allocatePoints(total, List({ actor: actor, lines: lines })) == List({ actor: actor, points: total })
pure def lawEqualTwo(total: int): bool = total >= 0 implies
  allocatePoints(total, List({ actor: 1, lines: 0 }, { actor: 2, lines: 0 })) ==
  List({ actor: 1, points: total / 2 + total % 2 }, { actor: 2, points: total / 2 })
pure def lawTenPointSplit(total: int): bool = total == 10 implies
  allocatePoints(total, List({ actor: 1, lines: 1 }, { actor: 2, lines: 3 })) ==
  List({ actor: 1, points: 3 }, { actor: 2, points: 7 })
```

### Source eligibility and fixed financial history are checked before any allocation is written

The writer verifies conservation at its input boundary. This protects the
journal even while general largest-remainder proof obligations are reviewed.
This check does not substitute for proving the allocation function.

The fixed value it divides follows the size table: a band of 0 or less,
an unassessed or zero-size assessment included, is worth 10 Points; band 1 is
worth 30, band 2 90, band 3 240 and band 4 450; band 5 and above is worth 750.
Every accepted unit is therefore worth at least 10 Points.

```quint
pure def canWriteAllocation(total: int, recipients: List[Recipient], completeLines: bool, frozen: bool): bool =
  eligibleAllocation(total, recipients, completeLines, frozen) and
  pointTotal(allocatePoints(total, recipients)) == total
pure def sizePoints(band: int): int =
  if (band <= 0) 10 else if (band == 1) 30 else if (band == 2) 90 else
  if (band == 3) 240 else if (band == 4) 450 else 750
pure def lawAcceptedMinimum(band: int): bool = sizePoints(band) >= 10
pure val totalValues = Set(0, 10, 30, 90)
```

### From December 2026 every accepted unit is worth the standard size and only a standout is worth more

Work accepted from 1 December 2026 no longer waits for its size: every
accepted unit is worth the standard 10 Points as it lands, whether or not
anyone sizes it. A size counts only above that. None, micro and small count
as the standard size, medium counts 30, large 90, extra large 240 and
exceptional 450, one band lower than before, so a medium unit is still worth
three small ones. A review follows the same table, from its finding and from
the pull request's size (operator decision, 23 December 2026: 96 of every
100 sizes were small or less, and a unit still waiting for one was paid a
third of the same work already sized).

```quint
pure def standardBand(band: int): int = if (band <= 1) 0 else band - 1
pure def standardPoints(points: int): int =
  if (points <= 0) 0 else if (points <= 30) 10 else if (points <= 90) 30 else
  if (points <= 240) 90 else if (points <= 450) 240 else 450
pure def lawStandardBandAgrees(band: int): bool =
  (band >= 0 and band <= 5) implies sizePoints(standardBand(band)) == standardPoints(sizePoints(band))
pure def lawStandardKeepsMinimum(band: int): bool = sizePoints(standardBand(band)) >= 10
```

### Simulation samples exercise missing, matching and conflicting evidence

These input sets bound simulation only. The generated guards accept every
value allowed by their declared types and product rules.

```quint
pure val actorValues = Set(0, 1, 2)
pure val bandValues = Set(0, 1, 2)
pure val linesValues = Set(0, 1, 2)
```
