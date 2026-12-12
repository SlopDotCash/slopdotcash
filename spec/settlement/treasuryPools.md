# Treasury-funded pools: seven rules and the monthly report

Owner direction of 4 December 2026 approved funding sponsored pools from the
treasury under rules holders will accept; holders vote on 15 December 2026.
On 6 December 2026 the owner approved publishing the seven proposed rules,
including the 500 USD follow-on minimum and the 1:1 monthly outside match,
ahead of that vote. The programme starts only after the holder vote passes
and a reviewed registry update records its first month and funded pools.
Operator decision, 7 December 2026: the 15 December 2026 vote runs on the
operator's market draft (four named pools at 250 or 500 USDG a month for
January to March 2027, no outside match required), not on these seven rules.
The terms page `/sponsored-pools`
(`packages/frontend/src/screens/public/terms/sponsored-pools.tsx`) states
that draft and does not show these rules.

The seventh rule keeps the programme apart from fee income: it draws only on
the treasury reserve, and fee income goes to the buyback under its own rule
([buyback purchase pool and burn](../fees/buybackPool.md)), which no
sponsored pool, report or verdict draws on or changes. Registry review keeps
the fee wallet off the treasury list; the report counts only deposits from
the listed treasury wallets as the treasury's.

The programme's registry is the public file
`apps/app/public/treasury-pools.json`, served at `/treasury-pools.json` and
changed only through reviewed pull requests, as the
[contributor allocation](./contributorAllocation.md) list is. It names the
programme's first month, the treasury wallets that fund it, the Slop Cash
team's own wallets and each sponsored pool: its project, its match basis,
its months in rotation, whether the Slop Cash team runs the project and the
wallets of the project's maintainers. `pnpm cli treasury-report --month YYYY-MM`
rebuilds a month's report from that file, each project's
[public deposits](./vaultDeposits.md) (`/api/v1/payments/projects/:id/deposits`,
walked page by page back to three months before the programme's first month
or the reported month, whichever is earlier, for every registered pool and
every project in `/api/v1/pool-funding`) and the public cycle index
(`/data/cycles/index.json`); it reads nothing private and names no depositor
or contributor (`apps/settlement/src/kernels/treasuryReport.ts`,
`packages/cli/src/commands/treasuryReport.ts`). It refuses to report when a
project's deposits could not be walked that far. Treasury money that reaches
a vault of a project neither registered nor listed by `/api/v1/pool-funding`
is not read. Amounts are micro-dollars of 6-decimal reference stablecoins;
a deposit in any other asset is unpriced. A vault month is funded by what it
holds at the start of that month, so a deposit made in one UTC month funds
the next one.

## Story: Fund sponsored pools from the treasury under seven rules

> As a SLOP holder, I want treasury money for sponsored pools capped, matched,
> rotated, labelled, reported and tested, and kept apart from the buyback, so
> that the treasury stops paying when no outside money follows.

### The treasury puts at most 10,000 USD into one month of the programme, for at most six months and 60,000 USD in all

The programme's months count from its first month, which the registry
names once holders have voted; before then no month is in the programme. A
month's treasury money is within budget when it is nothing or the month is
one of the six, and it is at most the monthly budget, and the programme's
treasury money to date is at most the whole budget.

```quint
import calendar as C from "./calendar"
pure val monthlyBudgetMicro = 10000000000
pure val programmeMonths = 6
pure val programmeBudgetMicro = monthlyBudgetMicro * programmeMonths
pure def programmeMonth(firstMonth: int, month: int): int =
  if (firstMonth <= 0 or month <= 0) 0 else C::ordinalPeriod(month) - C::ordinalPeriod(firstMonth) + 1
pure def inProgramme(firstMonth: int, month: int): bool =
  programmeMonth(firstMonth, month) >= 1 and programmeMonth(firstMonth, month) <= programmeMonths
pure def budgetKept(firstMonth: int, month: int, monthMicro: int, toDateMicro: int): bool =
  (monthMicro == 0 or inProgramme(firstMonth, month)) and monthMicro <= monthlyBudgetMicro and toDateMicro <= programmeBudgetMicro
pure val monthValues = Set(0, 202612, 202701, 202706, 202707)
pure val firstMonthValues = Set(0, 202701)
```

### Every sponsored pool names one match basis: an outside match, the project's consent to task licensing, or a standing share for the treasury

No pool runs on treasury money alone. The registry refuses a pool without
one of the three. A pool on an outside match keeps its basis in a month only
when outsiders fund that month with at least as much as the treasury does;
registry review alone attests the other two bases, which the report does not
check.

```quint
type MatchBasis = OutsideMatch | TaskLicensingConsent | TreasuryShare
type SponsoredPool = { project: str, team: bool, basis: MatchBasis, fromMonth: int, throughMonth: int, insiders: List[str] }
pure def matchKept(pool: SponsoredPool, treasuryMicro: int, outsideMicro: int): bool =
  pool.basis != OutsideMatch or outsideMicro >= treasuryMicro
```

### The treasury funds a pool only in a month of its rotation, and stops once two months in a row pass without outside money

A pool is in rotation from its first month through its last, or with no last
month for as long as the programme runs; a project out of rotation gets
nothing that month. Once a pool has been in rotation for the two months
before a month, the treasury funds that month only if outsiders put at least
500 USD in all into the pool for those two months and the month itself. A
deposit is the treasury's when one of the registry's treasury wallets sent
it, whatever its asset. It is outside money only when it is priced and
neither a treasury wallet, a Slop Cash team wallet nor a wallet of the
project's maintainers sent it; the team's and the maintainers' own deposits
are insider money and never count as outside money.

```quint
pure val followOnMonths = 2
pure val followOnMinimumMicro = 500000000
type Deposit = { project: str, month: int, depositor: str, micro: int, priced: bool }
pure def fundsMonth(d: Deposit): int = C::addPeriods(d.month, 1)
pure def fromTreasury(r: Registry, d: Deposit): bool = r.treasury.includes(d.depositor)
pure def fromInsider(r: Registry, d: Deposit): bool =
  r.teamWallets.includes(d.depositor) or r.pools.some(p => p.project == d.project and p.insiders.includes(d.depositor))
pure def outsideMoney(r: Registry, d: Deposit): bool = d.priced and not(fromTreasury(r, d)) and not(fromInsider(r, d))
pure def inRotation(pool: SponsoredPool, month: int): bool =
  month >= pool.fromMonth and (pool.throughMonth == 0 or month <= pool.throughMonth)
pure def followOnLapsed(r: Registry, deposits: List[Deposit], pool: SponsoredPool, month: int): bool =
  val windowStart = C::addPeriods(month, 0 - followOnMonths)
  pool.fromMonth <= windowStart and depositMicro(deposits.select(d => d.project == pool.project and outsideMoney(r, d) and
    fundsMonth(d) >= windowStart and fundsMonth(d) <= month)) < followOnMinimumMicro
pure def treasuryAllowed(r: Registry, deposits: List[Deposit], pool: SponsoredPool, month: int): bool =
  inRotation(pool, month) and not(followOnLapsed(r, deposits, pool, month))
pure val sponsoredSample: SponsoredPool = { project: "a", team: false, basis: OutsideMatch, fromMonth: 202701, throughMonth: 202706,
  insiders: List("m") }
pure val poolValues = Set(sponsoredSample, { ...sponsoredSample, team: true, basis: TreasuryShare, throughMonth: 0 },
  { ...sponsoredSample, fromMonth: 202702, throughMonth: 202702 })
pure val depositSample: Deposit = { project: "a", month: 202612, depositor: "t", micro: 5, priced: true }
pure val depositsValues = Set(List(), List(depositSample), List({ ...depositSample, priced: false }),
  List({ ...depositSample, depositor: "o", micro: 500000000 }),
  List(depositSample, { ...depositSample, month: 202702, depositor: "m", micro: 500000000 }))
```

### The team's own projects are labelled and take at most a quarter of the whole budget

A pool the Slop Cash team runs carries the team label in the registry and in
every report. The treasury money that team pools receive over the programme
is at most a quarter of the programme's budget.

```quint
pure val teamBudgetMicro = programmeBudgetMicro / 4
pure def teamShareKept(teamToDateMicro: int): bool = teamToDateMicro <= teamBudgetMicro
```

### One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed

For a month, each registered pool's line holds its team label, its match
basis, whether it is in rotation, the priced treasury, outside and insider
money that funds that month, how many deposits funding it are unpriced, the
awards its approved cycle of that month published and what of them was paid,
whether the treasury kept the rotation rule for it (no treasury deposit,
priced or not, funds a month the pool may not get) and whether it kept its
match basis. The month's treasury total is every priced treasury deposit
that funds the month, money that reached a project outside the registry
included; its outside, awarded and claimed totals add up the lines. The
report carries the programme's sums from its first month through that month
or its sixth, whichever is earlier, and the treasury money that reached
projects outside the registry over those months. With no first month every
sum to date is nothing.

A treasury deposit in an unpriced asset that funds the month, or a month the
sums to date cover, makes the report incomplete. The budget and the team
share are each broken when the priced sums already break them, otherwise
kept when the report is complete and unknown when it is not. The rules as a
whole are broken when the budget or the team share is broken, treasury money
reached a project outside the registry, or a pool broke its rotation or its
match basis; otherwise kept when the report is complete and unknown when it
is not.

```quint
type Award = { project: str, month: int, awardedMicro: int, claimedMicro: int }
type Registry = { firstMonth: int, treasury: List[str], teamWallets: List[str], pools: List[SponsoredPool] }
type Check = Kept | Broken | Unknown
type PoolLine = { project: str, team: bool, basis: MatchBasis, inRotation: bool, treasuryMicro: int, outsideMicro: int,
  insiderMicro: int, unpriced: int, awardedMicro: int, claimedMicro: int, rotationKept: bool, matchKept: bool }
type Verdict = Pending | Passed | Failed
type Report = { month: int, programmeMonth: int, complete: bool, unpricedTreasury: int, pools: List[PoolLine],
  treasuryMicro: int, outsideMicro: int, awardedMicro: int, claimedMicro: int, strayMicro: int, treasuryToDateMicro: int,
  outsideToDateMicro: int, awardedToDateMicro: int, claimedToDateMicro: int, teamToDateMicro: int, budget: Check,
  teamShare: Check, rules: Check, verdict: Verdict }
pure def depositMicro(deposits: List[Deposit]): int = deposits.foldl(0, (sum, d) => if (d.priced) sum + d.micro else sum)
pure def registered(r: Registry, project: str): bool = r.pools.some(p => p.project == project)
pure def teamProject(r: Registry, project: str): bool = r.pools.some(p => p.project == project and p.team)
pure def treasuryPaid(r: Registry, deposits: List[Deposit], project: str, month: int): bool =
  deposits.some(d => d.project == project and fundsMonth(d) == month and fromTreasury(r, d))
pure def checked(kept: bool, complete: bool): Check = if (not(kept)) Broken else if (complete) Kept else Unknown
pure def poolLine(r: Registry, deposits: List[Deposit], awards: List[Award], pool: SponsoredPool, month: int): PoolLine =
  val funding = deposits.select(d => d.project == pool.project and fundsMonth(d) == month)
  val treasury = depositMicro(funding.select(d => fromTreasury(r, d)))
  val outside = depositMicro(funding.select(d => outsideMoney(r, d)))
  val cycle = awards.select(a => a.project == pool.project and a.month == month)
  { project: pool.project, team: pool.team, basis: pool.basis, inRotation: inRotation(pool, month), treasuryMicro: treasury,
    outsideMicro: outside, insiderMicro: depositMicro(funding.select(d => not(fromTreasury(r, d)) and fromInsider(r, d))),
    unpriced: funding.select(d => not(d.priced)).length(),
    awardedMicro: cycle.foldl(0, (sum, a) => sum + a.awardedMicro), claimedMicro: cycle.foldl(0, (sum, a) => sum + a.claimedMicro),
    rotationKept: not(treasuryPaid(r, deposits, pool.project, month)) or treasuryAllowed(r, deposits, pool, month),
    matchKept: matchKept(pool, treasury, outside) }
pure def monthlyReport(r: Registry, deposits: List[Deposit], awards: List[Award], month: int): Report =
  val lastMonth = C::addPeriods(r.firstMonth, programmeMonths - 1)
  val through = if (month < lastMonth) month else lastMonth
  val counted = deposits.select(d => r.firstMonth > 0 and fundsMonth(d) >= r.firstMonth and fundsMonth(d) <= through)
  val countedTreasury = counted.select(d => fromTreasury(r, d))
  val unpricedTreasury = deposits.select(d => fromTreasury(r, d) and not(d.priced) and
    (fundsMonth(d) == month or (r.firstMonth > 0 and fundsMonth(d) >= r.firstMonth and fundsMonth(d) <= through))).length()
  val complete = unpricedTreasury == 0
  val countedAwards = awards.select(a => r.firstMonth > 0 and registered(r, a.project) and a.month >= r.firstMonth and a.month <= through)
  val lines = r.pools.listMap(p => poolLine(r, deposits, awards, p, month))
  val monthTreasury = depositMicro(deposits.select(d => fundsMonth(d) == month and fromTreasury(r, d)))
  val toDate = depositMicro(countedTreasury)
  val stray = depositMicro(countedTreasury.select(d => not(registered(r, d.project))))
  val team = depositMicro(countedTreasury.select(d => teamProject(r, d.project)))
  val budget = budgetKept(r.firstMonth, month, monthTreasury, toDate)
  val outside = depositMicro(counted.select(d => registered(r, d.project) and outsideMoney(r, d)))
  val awarded = countedAwards.foldl(0, (sum, a) => sum + a.awardedMicro)
  val claimed = countedAwards.foldl(0, (sum, a) => sum + a.claimedMicro)
  { month: month, programmeMonth: programmeMonth(r.firstMonth, month), complete: complete, unpricedTreasury: unpricedTreasury,
    pools: lines, treasuryMicro: monthTreasury, outsideMicro: lines.foldl(0, (sum, l) => sum + l.outsideMicro),
    awardedMicro: lines.foldl(0, (sum, l) => sum + l.awardedMicro), claimedMicro: lines.foldl(0, (sum, l) => sum + l.claimedMicro),
    strayMicro: stray, treasuryToDateMicro: toDate, outsideToDateMicro: outside, awardedToDateMicro: awarded,
    claimedToDateMicro: claimed, teamToDateMicro: team, budget: checked(budget, complete),
    teamShare: checked(teamShareKept(team), complete),
    rules: checked(budget and teamShareKept(team) and stray == 0 and lines.every(l => l.rotationKept and l.matchKept), complete),
    verdict: sixMonthVerdict(r.firstMonth, month, complete, toDate, outside, awarded, claimed) }
pure def lawALapsedPoolWithTreasuryMoneyBreaksRotation(r: Registry, deposits: List[Deposit], awards: List[Award],
  pool: SponsoredPool, month: int): bool =
  (treasuryPaid(r, deposits, pool.project, month) and not(treasuryAllowed(r, deposits, pool, month)))
    implies not(poolLine(r, deposits, awards, pool, month).rotationKept)
pure val rValues = Set({ firstMonth: 202701, treasury: List("t"), teamWallets: List("w"), pools: List(sponsoredSample) },
  { firstMonth: 0, treasury: List(), teamWallets: List(), pools: List() })
pure val awardsValues = Set(List(), List({ project: "a", month: 202702, awardedMicro: 10, claimedMicro: 9 }))
```

### After its sixth month the programme passes only with 2 USD from outsiders for each treasury dollar and 85% of its awards claimed

Until the programme's sixth month, and whenever the report is incomplete,
the test is pending. From then on it reads the programme's sums over its six
months: it passes when outsiders paid at least twice what the treasury paid
and at least 85% of what was awarded has been claimed, and fails otherwise.
Insider money is not outside money here either.

```quint
pure val outsidePerTreasuryDollar = 2
pure val claimedPercent = 85
pure def sixMonthVerdict(firstMonth: int, month: int, complete: bool, treasuryMicro: int, outsideMicro: int,
  awardedMicro: int, claimedMicro: int): Verdict =
  if (not(complete) or programmeMonth(firstMonth, month) < programmeMonths) Pending
  else if (outsideMicro >= outsidePerTreasuryDollar * treasuryMicro and claimedMicro * 100 >= claimedPercent * awardedMicro) Passed
  else Failed
pure def lawNoVerdictBeforeTheSixthMonth(firstMonth: int, month: int, complete: bool, treasuryMicro: int, outsideMicro: int,
  awardedMicro: int, claimedMicro: int): bool =
  programmeMonth(firstMonth, month) < programmeMonths implies
    sixMonthVerdict(firstMonth, month, complete, treasuryMicro, outsideMicro, awardedMicro, claimedMicro) == Pending
```
