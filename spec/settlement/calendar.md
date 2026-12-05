# UTC calendar months of an instant

PRD sections 6 and 11 date monthly promises, filings and their deadlines by
the UTC calendar month. Instants are whole seconds since 1970-01-01T00:00:00Z.
A month is written `YYYYMM`, as [monthly allocations](./monthly.md) writes it;
the referral ledger counts months as ordinals, `year * 12 + month - 1`. This
library converts an instant to its month with the proleptic Gregorian
civil-from-days arithmetic and no loop.

## Story: Name the month of an instant

### An instant belongs to the UTC month that contains its second

An instant before 1970 has no month here and maps to zero, which no caller
accepts as a month. Development `backend/payments/vault-snapshots.ts`
(`blockTime.slice(0, 7)`) and `scripts/check-referral-roots.ts`
(`pendingPeriods`) read the month from the ISO date the same way.

```quint
pure def utcPeriod(seconds: int): int =
  val z = seconds / 86400 + 719468
  val era = z / 146097
  val dayOfEra = z - era * 146097
  val yearOfEra = (dayOfEra - dayOfEra / 1460 + dayOfEra / 36524 - dayOfEra / 146096) / 365
  val dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100)
  val shiftedMonth = (5 * dayOfYear + 2) / 153
  val month = if (shiftedMonth < 10) shiftedMonth + 3 else shiftedMonth - 9
  val year = yearOfEra + era * 400 + (if (month <= 2) 1 else 0)
  if (seconds < 0) 0 else year * 100 + month
pure def ordinalPeriod(period: int): int = (period / 100) * 12 + period % 100 - 1
```

## Story: Count whole months

### Adding months counts on the ordinal month, so December 2026 plus two is February 2027

A month lock's months and the months a pledge read asks for are counted
this way (development `src/lib/month-lock.ts`, `lockPeriods`). A month
before year 0 has no successor here and maps to zero.

```quint
pure def addPeriods(period: int, count: int): int =
  val ordinal = ordinalPeriod(period) + count
  if (ordinal < 0) 0 else (ordinal / 12) * 100 + ordinal % 12 + 1
```

## Story: Know when a month is paid

> As a contributor, I want one published pay day for every month, so I know
> when a funded month's award reaches me and when it is late.

### A month's pay day is one fixed day of the following UTC month, after the cutoff and inside every month

Every project's month has the same pay day: day `payDayOfMonth` of the
following UTC month, at its first second. This constant is the only place
the day is set. The month's cutoff is 72 hours after the month ends, the
start of the fourth day of the following month ([monthly
allocations](./monthly.md) `cutoff`), and the vault contract admits the
month's allocation from then until 72 hours after the following month ends
([monthly commitment](./monthlyCommitment.md) `windowOpensAt` and
`windowClosesAt`). The pay day falls after the cutoff day, so a month frozen
at its cutoff is frozen before it, and on or before the 28th, so every month
has it and the commitment window is still open on it. Passing the pay day
closes and forfeits nothing: a month not yet funded stays owed and its
obligations are created once its vault covers it (monthly allocations, "Fresh
finalized free funds must cover this month and every earlier unreserved
obligation"), and a month whose commitment window closes unadmitted stays
payable one award at a time (monthly commitment, "An unadmitted month whose
window closes is refused and funds stay free").

```quint
type PayDay = { payPeriod: int, day: int }
pure val payDayOfMonth = 10
pure val cutoffDayOfMonth = 4
pure val shortestMonthDays = 28
pure def payDayOf(period: int): PayDay = { payPeriod: addPeriods(period, 1), day: payDayOfMonth }
pure def lawPayDayFollowsTheCutoffInsideTheNextMonth(period: int): bool =
  val payDay = payDayOf(period)
  payDay.payPeriod == addPeriods(period, 1) and payDay.day > cutoffDayOfMonth and payDay.day <= shortestMonthDays
pure val periodValues = Set(202611, 202612, 202701)
```
