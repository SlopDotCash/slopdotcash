# Treasury-funded pools: seven rules and the monthly report

Owner direction of 4 December 2026 approved funding sponsored pools from the
treasury under rules holders will accept; holders vote on 15 December 2026.
The seven rules below are a proposal: the owner has not decided their
thresholds, and each threshold is one named constant here so that a decision
changes one value. The terms page `/sponsored-pools`
(`packages/frontend/src/screens/public/terms/sponsored-pools.tsx`) publishes
them.

The programme's registry is the public file
`apps/app/public/treasury-pools.json`, served at `/treasury-pools.json` and
changed only through reviewed pull requests, as the
[contributor allocation](./contributorAllocation.md) list is. It names the
programme's first month, the treasury wallets that fund it and each sponsored
pool: its project, its match basis, its months in rotation and whether the
Slop Cash team runs the project. `pnpm cli treasury-report --month YYYY-MM`
rebuilds a month's report from that file, each project's
[public deposits](./vaultDeposits.md) (`/api/v1/payments/projects/:id/deposits`,
for every registered pool and every project in `/api/v1/pool-funding`) and the
public cycle index (`/data/cycles/index.json`); it reads nothing private and
names no depositor or contributor (`apps/settlement/src/kernels/treasuryReport.ts`,
`packages/cli/src/commands/treasuryReport.ts`). Amounts are micro-dollars of
6-decimal reference stablecoins. A vault month is funded by what it holds at
the start of that month, so a deposit made in one UTC month funds the next
one.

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
one of the three.

```quint
type MatchBasis = OutsideMatch | TaskLicensingConsent | TreasuryShare
type SponsoredPool = { project: str, team: bool, basis: MatchBasis, fromMonth: int, throughMonth: int }
```

### The treasury funds a pool only in a month of its rotation, and stops once two months in a row pass without outside money

A pool is in rotation from its first month through its last, or with no last
month for as long as the programme runs; a project out of rotation gets
nothing that month. Once a pool has been in rotation for the two months
before a month, the treasury funds that month only if an outsider funded the
pool for one of those two months or for the month itself. A deposit counts
as the treasury's only when one of the registry's treasury wallets sent it;
every other deposit is outside money.

```quint
pure val followOnMonths = 2
type Deposit = { project: str, month: int, depositor: str, micro: int }
pure def fundsMonth(d: Deposit): int = C::addPeriods(d.month, 1)
pure def fromTreasury(treasury: List[str], d: Deposit): bool = treasury.includes(d.depositor)
pure def inRotation(pool: SponsoredPool, month: int): bool =
  month >= pool.fromMonth and (pool.throughMonth == 0 or month <= pool.throughMonth)
pure def followOnLapsed(treasury: List[str], deposits: List[Deposit], pool: SponsoredPool, month: int): bool =
  val windowStart = C::addPeriods(month, 0 - followOnMonths)
  pool.fromMonth <= windowStart and not(deposits.some(d => d.project == pool.project and not(fromTreasury(treasury, d)) and
    d.micro > 0 and fundsMonth(d) >= windowStart and fundsMonth(d) <= month))
pure def treasuryAllowed(treasury: List[str], deposits: List[Deposit], pool: SponsoredPool, month: int): bool =
  inRotation(pool, month) and not(followOnLapsed(treasury, deposits, pool, month))
pure def lawAPoolOutOfRotationGetsNothing(treasury: List[str], deposits: List[Deposit], pool: SponsoredPool, month: int): bool =
  not(inRotation(pool, month)) implies not(treasuryAllowed(treasury, deposits, pool, month))
pure val sponsoredSample: SponsoredPool = { project: "a", team: false, basis: OutsideMatch, fromMonth: 202701, throughMonth: 202706 }
pure val poolValues = Set(sponsoredSample, { ...sponsoredSample, team: true, basis: TreasuryShare, throughMonth: 0 },
  { ...sponsoredSample, fromMonth: 202702, throughMonth: 202702 })
pure val depositSample: Deposit = { project: "a", month: 202612, depositor: "t", micro: 5 }
pure val depositsValues = Set(List(), List(depositSample), List({ ...depositSample, depositor: "o" }),
  List(depositSample, { ...depositSample, month: 202702, depositor: "o" }))
pure val treasuryValues = Set(List(), List("t"))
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
basis, whether it is in rotation, the treasury and outside money that funds
that month, the awards its approved cycle of that month published and what
of them was paid, and whether the treasury kept the rotation rule for it.
The report adds the lines up; carries the programme's sums from its first
month through that month or its sixth, whichever is earlier; counts treasury
money that reached a project outside the registry; and says whether the
budget, the team share and every pool's rotation were kept. A report built
from a deposit list that may have been cut short is marked incomplete. With
no first month every sum to date is nothing.

```quint
type Award = { project: str, month: int, awardedMicro: int, claimedMicro: int }
type Registry = { firstMonth: int, treasury: List[str], pools: List[SponsoredPool] }
type PoolLine = { project: str, team: bool, basis: MatchBasis, inRotation: bool, treasuryMicro: int, outsideMicro: int,
  awardedMicro: int, claimedMicro: int, rotationKept: bool }
type Verdict = Pending | Passed | Failed
type Report = { month: int, programmeMonth: int, complete: bool, pools: List[PoolLine], treasuryMicro: int, outsideMicro: int,
  awardedMicro: int, claimedMicro: int, strayMicro: int, treasuryToDateMicro: int, outsideToDateMicro: int,
  awardedToDateMicro: int, claimedToDateMicro: int, teamToDateMicro: int, budgetKept: bool, teamShareKept: bool,
  rulesKept: bool, verdict: Verdict }
pure def depositMicro(deposits: List[Deposit]): int = deposits.foldl(0, (sum, d) => sum + d.micro)
pure def registered(r: Registry, project: str): bool = r.pools.some(p => p.project == project)
pure def teamProject(r: Registry, project: str): bool = r.pools.some(p => p.project == project and p.team)
pure def poolLine(r: Registry, deposits: List[Deposit], awards: List[Award], pool: SponsoredPool, month: int): PoolLine =
  val funding = deposits.select(d => d.project == pool.project and fundsMonth(d) == month)
  val treasury = depositMicro(funding.select(d => fromTreasury(r.treasury, d)))
  val cycle = awards.select(a => a.project == pool.project and a.month == month)
  { project: pool.project, team: pool.team, basis: pool.basis, inRotation: inRotation(pool, month), treasuryMicro: treasury,
    outsideMicro: depositMicro(funding.select(d => not(fromTreasury(r.treasury, d)))),
    awardedMicro: cycle.foldl(0, (sum, a) => sum + a.awardedMicro), claimedMicro: cycle.foldl(0, (sum, a) => sum + a.claimedMicro),
    rotationKept: treasury == 0 or treasuryAllowed(r.treasury, deposits, pool, month) }
pure def monthlyReport(r: Registry, deposits: List[Deposit], awards: List[Award], month: int, complete: bool): Report =
  val lastMonth = C::addPeriods(r.firstMonth, programmeMonths - 1)
  val through = if (month < lastMonth) month else lastMonth
  val counted = deposits.select(d => r.firstMonth > 0 and fundsMonth(d) >= r.firstMonth and fundsMonth(d) <= through)
  val countedTreasury = counted.select(d => fromTreasury(r.treasury, d))
  val countedAwards = awards.select(a => r.firstMonth > 0 and registered(r, a.project) and a.month >= r.firstMonth and a.month <= through)
  val lines = r.pools.listMap(p => poolLine(r, deposits, awards, p, month))
  val monthTreasury = depositMicro(deposits.select(d => fundsMonth(d) == month and fromTreasury(r.treasury, d)))
  val toDate = depositMicro(countedTreasury)
  val stray = depositMicro(countedTreasury.select(d => not(registered(r, d.project))))
  val team = depositMicro(countedTreasury.select(d => teamProject(r, d.project)))
  val budget = budgetKept(r.firstMonth, month, monthTreasury, toDate)
  val outside = depositMicro(counted.select(d => registered(r, d.project) and not(fromTreasury(r.treasury, d))))
  val awarded = countedAwards.foldl(0, (sum, a) => sum + a.awardedMicro)
  val claimed = countedAwards.foldl(0, (sum, a) => sum + a.claimedMicro)
  { month: month, programmeMonth: programmeMonth(r.firstMonth, month), complete: complete, pools: lines,
    treasuryMicro: monthTreasury, outsideMicro: lines.foldl(0, (sum, l) => sum + l.outsideMicro),
    awardedMicro: lines.foldl(0, (sum, l) => sum + l.awardedMicro), claimedMicro: lines.foldl(0, (sum, l) => sum + l.claimedMicro),
    strayMicro: stray, treasuryToDateMicro: toDate, outsideToDateMicro: outside, awardedToDateMicro: awarded,
    claimedToDateMicro: claimed, teamToDateMicro: team, budgetKept: budget, teamShareKept: teamShareKept(team),
    rulesKept: budget and teamShareKept(team) and stray == 0 and lines.every(l => l.rotationKept),
    verdict: sixMonthVerdict(r.firstMonth, month, complete, toDate, outside, awarded, claimed) }
```

### After its sixth month the programme passes only with 2 USD from outsiders for each treasury dollar and 85% of its awards claimed

Until the programme's sixth month, and whenever the report is incomplete,
the test is pending. From then on it reads the programme's sums over its six
months: it passes when outsiders paid at least twice what the treasury paid
and at least 85% of what was awarded has been claimed, and fails otherwise.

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

### The programme draws only on the treasury reserve and never changes the buyback rule

Fee income goes to the buyback under its own rule
([buyback purchase pool and burn](../fees/buybackPool.md)). No sponsored
pool, report or verdict draws on it or changes its share.

```quint
type FundingSource = TreasuryReserve | FeeIncome
pure def programmeMayDrawOn(source: FundingSource): bool = source == TreasuryReserve
pure def lawFeeIncomeNeverFundsAPool(source: FundingSource): bool = source == FeeIncome implies not(programmeMayDrawOn(source))
```
