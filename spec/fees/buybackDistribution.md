# Contributor distribution of acquired SLOP

Operator decision, 14 December 2026: the contributor distribution is
withdrawn. The [purchase pool](./buybackPool.md) burns half of all acquired
SLOP and its contributor share is always zero, so every month's amount is
zero, and `SLOP_DISTRIBUTION_MODE` is `off` in production and staging. This
specification records the withdrawn design; nothing it describes moves SLOP.

The repository owner's request of 6 December 2026 replaces burning with
distribution: the share of acquired SLOP that the [purchase
pool](./buybackPool.md) used to burn is shared once a month among the
contributors and maintainers of registered projects. PRD section 6 records
this request ("SLOP contributor distribution", BUY-08 to BUY-14) and lists its
open owner decisions in section 9. This library computes one
closed UTC month's distribution. It moves nothing. [Stored
filings](./distributionFilings.md) keep each month from December 2026 once
after its allocations freeze (owner decision, 11 December 2026), and the
[distribution program](../settlement/slopDistribution.md) and [distributor
funding](./distributionFunding.md) root and fund it, in dry run until the
owner's activation change.

The distribution reads Points, payout exclusions and the month's reserved
stablecoin; it never writes them. It never changes a project's Points, a
reward share, a rank or any pool payment, so a member's SLOP from this
distribution is never an input to [monthly allocations](../settlement/monthly.md)
or to [reward weights](../settlement/payoutExclusions.md).

Amounts are SLOP base units in full-width Amount limbs
([money](../settlement/money.md)); there is no float and no price. A project's
weight is the stablecoin its vault reserved or paid to contributors for the
month, in USD micro-units: the frozen month total, counted only when
obligations were created for it and only in a six-decimal reference
stablecoin ([public records](../settlement/publicRecords.md),
`usdMicroAsset`). A pool in a project token, an unfunded month and a
points-only month weigh zero, since Slop has no price for a project token.

The month's distributable amount is the pool's contributor share at the
month's close less everything earlier filings placed (`outstanding`), so
what a month carries is offered again the next month with the new share,
and nothing is placed twice.

## Story: Share the month's contributor SLOP across projects and their members

> As a contributor to a funded project, I want the SLOP bought with Slop's
> fees to reach the people who did the month's accepted work, in proportion to
> what the project funded, so that no one project can take the whole month.

### The month's amount is split across projects by weight, and no project receives more than the cap

The cap is 2,000 basis points (20%) of the month's distributable amount,
rounded down. This value is the owner's to set; the 20% default is pending
owner confirmation. Each project with positive weight receives the month's
amount times its weight over the total weight, rounded down. A project whose
quota exceeds the cap receives exactly the cap, and what it would have taken
above the cap is shared again among the projects still below it, by weight,
until no project exceeds the cap. A project at the cap stays there. What no
project can take, such as everything beyond five capped projects' worth, and
the units lost to rounding down, is carried. A project with no weight
receives nothing. A month whose amount is not a valid Amount, or whose
projects repeat an identifier, carry an invalid reserved amount, or list an
account twice, or an account or weight that is not positive, among their
contributors or maintainers, is invalid: it places nothing and carries
everything, and the filing refuses it rather than file a different
distribution. A row with no Points or no decision is not a weight and is
left out before the split.

```quint
import money as M from "../settlement/money"
import allocation as A from "../settlement/allocation"
import payoutExclusions as X from "../settlement/payoutExclusions"
type ProjectMonth = { project: str, reserved: M::Amount, usdMicro: bool, obligationsCreated: bool,
  exclusions: List[X::Exclusion], contributors: List[A::Weight], maintainers: List[A::Weight] }
pure val capBasisPoints = 2000
pure def capOf(total: M::Amount): M::Amount = if (M::validAmount(total))
  M::divideAmounts(M::multiplyAmounts(total, M::smallAmount(capBasisPoints)), M::smallAmount(M::basisPointsScale)).quotient else M::zero
pure def projectWeight(p: ProjectMonth): M::Amount = if (p.usdMicro and p.obligationsCreated) p.reserved else M::zero
pure def distinctWeights(weights: List[A::Weight]): bool = weights.every(w => w.actor > 0 and M::validAmount(w.weight)
  and M::positiveAmount(w.weight) and weights.select(o => o.actor == w.actor).length() == 1)
pure def validMonth(total: M::Amount, projects: List[ProjectMonth]): bool = M::validAmount(total)
  and projects.every(p => p.project != "" and M::validAmount(p.reserved) and distinctWeights(p.contributors)
    and distinctWeights(p.maintainers) and projects.select(o => o.project == p.project).length() == 1)
pure def totalWeight(projects: List[ProjectMonth]): M::Amount = projects.foldl(M::zero, (sum, p) => M::addAmounts(sum, projectWeight(p)))
pure def uncappedOf(projects: List[ProjectMonth], capped: List[str]): List[ProjectMonth] =
  projects.select(p => M::positiveAmount(projectWeight(p)) and not(capped.includes(p.project)))
pure def restAfterCaps(total: M::Amount, cap: M::Amount, capped: List[str]): M::Amount =
  capped.foldl(total, (rest, ignored) => M::subtractAmounts(rest, cap))
pure def fillRound(total: M::Amount, cap: M::Amount, projects: List[ProjectMonth], capped: List[str]): List[str] =
  val uncapped = uncappedOf(projects, capped)
  val rest = restAfterCaps(total, cap, capped)
  val uncappedWeight = totalWeight(uncapped)
  capped.concat(uncapped.select(p => M::compareAmounts(M::multiplyAmounts(rest, projectWeight(p)), M::multiplyAmounts(cap, uncappedWeight)) > 0)
    .listMap(p => p.project))
pure def cappedProjects(total: M::Amount, projects: List[ProjectMonth]): List[str] =
  val cap = capOf(total)
  projects.foldl(List(), (capped, p) => fillRound(total, cap, projects, capped))
type Part = { project: str, amount: M::Amount }
pure def projectParts(total: M::Amount, projects: List[ProjectMonth]): List[Part] =
  val admitted = validMonth(total, projects)
  val cap = capOf(total)
  val capped = if (admitted) cappedProjects(total, projects) else List()
  val uncapped = uncappedOf(projects, capped)
  val rest = restAfterCaps(total, cap, capped)
  val uncappedWeight = totalWeight(uncapped)
  projects.listMap(p => { project: p.project, amount:
    if (not(admitted) or not(M::positiveAmount(projectWeight(p)))) M::zero
    else if (capped.includes(p.project)) cap
    else M::divideAmounts(M::multiplyAmounts(rest, projectWeight(p)), uncappedWeight).quotient })
pure def partIn(parts: List[Part], project: str): M::Amount =
  parts.foldl(M::zero, (found, part) => if (part.project == project) part.amount else found)
pure def partOf(total: M::Amount, projects: List[ProjectMonth], project: str): M::Amount = partIn(projectParts(total, projects), project)
```

### Inside a project, maintainers take a quarter when a decision counted, and contributors share the rest by accepted work

The maintainer part is 2,500 basis points (25%) of the project's part,
rounded down. It is split among the accounts with decisions on outside pull
requests that month, counted as the [maintainer
share](../settlement/maintainerShare.md) counts them, in proportion to their
decisions. When no decision counted, the maintainer part is zero and the
whole part goes to contributors; a repeated or invalid maintainer row makes
the month invalid instead. The rest is split among contributors in
proportion to the closed month's accepted-work Points. Both splits use the full-width
largest remainder of [allocation](../settlement/allocation.md), equal
remainders going to the lower GitHub actor ID. An account on the project's
payout exclusion list for the month is left out of both splits. A project
without a contributor weight places nothing, and its whole part is carried.
One account may receive both a contributor entry and a maintainer entry. No
entry is for zero.

```quint
type Role = Contributor | Maintainer
type Entry = { actor: int, role: Role, project: str, amount: M::Amount }
pure val maintainerBasisPoints = 2500
pure def eligible(weights: List[A::Weight], exclusions: List[X::Exclusion], period: int): List[A::Weight] =
  weights.select(w => not(X::excludedIn(exclusions, w.actor, period)))
pure def maintainerPart(part: M::Amount, maintainers: List[A::Weight]): M::Amount =
  if (A::validWeights(maintainers))
    M::divideAmounts(M::multiplyAmounts(part, M::smallAmount(maintainerBasisPoints)), M::smallAmount(M::basisPointsScale)).quotient
  else M::zero
pure def entriesOf(shares: List[A::Share], role: Role, project: str): List[Entry] =
  shares.select(s => M::positiveAmount(s.amount)).listMap(s => { actor: s.actor, role: role, project: project, amount: s.amount })
pure def projectEntries(period: int, p: ProjectMonth, part: M::Amount): List[Entry] =
  val contributors = eligible(p.contributors, p.exclusions, period)
  val maintainers = eligible(p.maintainers, p.exclusions, period)
  val placed = M::positiveAmount(part) and A::validWeights(contributors)
  val toMaintainers = if (placed) maintainerPart(part, maintainers) else M::zero
  val toContributors = if (placed) A::allocateAmounts(M::subtractAmounts(part, toMaintainers), contributors) else List()
  val maintainerShares = if (M::positiveAmount(toMaintainers)) A::allocateAmounts(toMaintainers, maintainers) else List()
  entriesOf(toContributors, Contributor, p.project).concat(entriesOf(maintainerShares, Maintainer, p.project))
```

### The month's distribution places every unit once or carries it to the next month

The distribution lists each project's part, every member's entry and the
carry. The carry is the month's amount less everything placed: the units no
project could take under the cap, the units lost to rounding down, and the
whole part of each project without a contributor weight. The month's amount
is `outstanding`: the pool's contributor share less everything earlier
filings placed. The carry is therefore part of the next month's amount,
beside the month's new contributor share of acquired SLOP; it is never
burned and never given to a capped project in the month it was carried
from. A placed total above the share is invalid and files nothing.

```quint
type ProjectShare = { project: str, part: M::Amount, placed: M::Amount }
type Distribution = { period: int, total: M::Amount, projects: List[ProjectShare], entries: List[Entry], carry: M::Amount }
pure def entriesTotal(entries: List[Entry]): M::Amount = entries.foldl(M::zero, (sum, e) => M::addAmounts(sum, e.amount))
pure def placedIn(entries: List[Entry], project: str): M::Amount = entriesTotal(entries.select(e => e.project == project))
pure def distribute(period: int, total: M::Amount, projects: List[ProjectMonth]): Distribution =
  val parts = projectParts(total, projects)
  val perProject = projects.listMap(p => projectEntries(period, p, partIn(parts, p.project)))
  val entries = perProject.foldl(List(), (acc, es) => acc.concat(es))
  val shares = projects.listMap(p => { project: p.project, part: partIn(parts, p.project),
    placed: placedIn(entries, p.project) })
  { period: period, total: total, projects: shares, entries: entries,
    carry: if (M::validAmount(total)) M::subtractAmounts(total, entriesTotal(entries)) else M::zero }
pure def outstanding(share: M::Amount, placedBefore: M::Amount): M::Amount =
  if (M::validAmount(share) and M::validAmount(placedBefore) and M::compareAmounts(placedBefore, share) <= 0)
    M::subtractAmounts(share, placedBefore)
  else M::zero
```

### Laws of the month's distribution

Every unit of a valid month is placed once or carried. No project's part,
and no project's placed total, exceeds the cap. The maintainer entries of a
project never exceed a quarter of its part. A project with no weight and an
excluded account receive nothing. Raising one project's weight never lowers
its part. Listing the projects in another order changes no entry and no
carry. Every amount is a valid whole number of base units. Everything placed
over all months never exceeds the pool's contributor share.

```quint
pure def maintainedIn(entries: List[Entry], project: str): M::Amount =
  entriesTotal(entries.select(e => e.project == project and e.role == Maintainer))
pure def reversed(projects: List[ProjectMonth]): List[ProjectMonth] = projects.foldl(List(), (acc, p) => List(p).concat(acc))
pure def sameEntries(a: List[Entry], b: List[Entry]): bool = a.length() == b.length() and a.every(e => b.includes(e)) and b.every(e => a.includes(e))
pure def raised(projects: List[ProjectMonth], project: str, extra: M::Amount): List[ProjectMonth] =
  projects.listMap(p => if (p.project == project) { ...p, reserved: M::addAmounts(p.reserved, extra) } else p)
pure def lawDistributionConserves(period: int, total: M::Amount, projects: List[ProjectMonth]): bool =
  val d = distribute(period, total, projects)
  M::validAmount(total) implies (M::compareAmounts(entriesTotal(d.entries), total) <= 0
    and M::equalAmounts(M::addAmounts(entriesTotal(d.entries), d.carry), total))
pure def lawNoProjectAboveCap(period: int, total: M::Amount, projects: List[ProjectMonth]): bool =
  distribute(period, total, projects).projects.every(s => M::compareAmounts(s.part, capOf(total)) <= 0
    and M::compareAmounts(s.placed, s.part) <= 0)
pure def lawMaintainersWithinAQuarter(period: int, total: M::Amount, projects: List[ProjectMonth]): bool =
  val d = distribute(period, total, projects)
  d.projects.every(s => M::compareAmounts(
    M::multiplyAmounts(maintainedIn(d.entries, s.project), M::smallAmount(M::basisPointsScale)),
    M::multiplyAmounts(s.part, M::smallAmount(maintainerBasisPoints))) <= 0)
pure def lawZeroWeightReceivesNothing(period: int, total: M::Amount, projects: List[ProjectMonth]): bool =
  val d = distribute(period, total, projects)
  projects.every(p => not(M::positiveAmount(projectWeight(p))) implies
    (d.projects.every(s => s.project == p.project implies s.part == M::zero) and d.entries.every(e => e.project != p.project)))
pure def lawExcludedReceivesNothing(period: int, total: M::Amount, projects: List[ProjectMonth]): bool =
  val d = distribute(period, total, projects)
  projects.every(p => d.entries.every(e => (e.project == p.project) implies not(X::excludedIn(p.exclusions, e.actor, period))))
pure def lawRaisingWeightNeverLowersPart(period: int, total: M::Amount, projects: List[ProjectMonth], extra: M::Amount): bool =
  val first = projects.nthOr(0, { project: "", reserved: M::zero, usdMicro: true, obligationsCreated: true, exclusions: List(),
    contributors: List(), maintainers: List() })
  M::validAmount(extra) implies
    M::compareAmounts(partOf(total, raised(projects, first.project, extra), first.project), partOf(total, projects, first.project)) >= 0
pure def lawOrderIndependent(period: int, total: M::Amount, projects: List[ProjectMonth]): bool =
  val d = distribute(period, total, projects)
  val r = distribute(period, total, reversed(projects))
  sameEntries(d.entries, r.entries) and M::equalAmounts(d.carry, r.carry)
pure def lawAmountsWhole(period: int, total: M::Amount, projects: List[ProjectMonth]): bool =
  val d = distribute(period, total, projects)
  M::validAmount(total) implies (M::validAmount(d.carry) and d.entries.every(e => M::validAmount(e.amount) and M::positiveAmount(e.amount))
    and d.projects.every(s => M::validAmount(s.part) and M::validAmount(s.placed)))
pure def lawPlacedWithinShare(period: int, share: M::Amount, placedBefore: M::Amount, projects: List[ProjectMonth]): bool =
  val d = distribute(period, outstanding(share, placedBefore), projects)
  (M::validAmount(share) and M::validAmount(placedBefore) and M::compareAmounts(placedBefore, share) <= 0) implies
    M::compareAmounts(M::addAmounts(placedBefore, entriesTotal(d.entries)), share) <= 0
```

### Simulation samples

These sets bound simulation only.

```quint
pure val sampleOwner: X::Exclusion = { actor: 3, relationship: X::ProjectOwner, fromPeriod: 202601, untilPeriod: 0 }
pure val funded: ProjectMonth = { project: "a", reserved: List(0, 0, 5), usdMicro: true, obligationsCreated: true, exclusions: List(),
  contributors: List({ actor: 1, weight: List(30) }, { actor: 2, weight: List(10) }, { actor: 3, weight: List(5) }),
  maintainers: List({ actor: 3, weight: List(2) }, { actor: 4, weight: List(1) }) }
pure val periodValues = Set(202612)
pure val totalValues = Set(List(0), List(7), List(0, 1), List(999, 999, 3))
pure val extraValues = Set(List(1), List(0, 0, 9))
pure val shareValues = Set(List(7), List(999, 999, 3))
pure val placedBeforeValues = Set(List(0), List(3), List(0, 0, 4))
pure val projectsValues = Set(
  List(),
  List(funded),
  List(funded, { ...funded, project: "b", reserved: List(0, 0, 1), maintainers: List() }),
  List(funded, { ...funded, project: "b", reserved: List(0, 0, 9), usdMicro: false },
    { ...funded, project: "c", reserved: List(0, 0, 2), contributors: List() }),
  List({ ...funded, exclusions: List(sampleOwner) }, { ...funded, project: "b", obligationsCreated: false }, { ...funded, project: "c", reserved: List(0, 2) },
    { ...funded, project: "d", reserved: List(500) }, { ...funded, project: "e", reserved: List(0, 0, 1) },
    { ...funded, project: "f", reserved: List(0, 0, 1) }),
  List(funded, funded),
  List(funded, { ...funded, project: "b", maintainers: List({ actor: 3, weight: List(2) }, { actor: 3, weight: List(1) }) }))
```
