# Stored SLOP distribution filings and the distributor binding

Operator decision, 14 December 2026: the contributor distribution is
withdrawn. The [purchase pool](./buybackPool.md) burns half of all acquired
SLOP and its contributor share is always zero, so every month's amount is
zero, and `SLOP_DISTRIBUTION_MODE` is `off` in production and staging. This
specification records the withdrawn design; nothing it describes moves SLOP.

PRD section 6 ("SLOP contributor distribution", BUY-13 to BUY-18) stores
each closed month's [distribution](./buybackDistribution.md) once and binds
the program to its own distributor deployment. Owner decision, 11 December
2026: the first distributed month is December 2026, and its filing includes
the unburned quarter acquired since 12 November 2026 (backlog included); the
fee-wallet key may fund only a pinned second ReferralDistributor instance
and a new, separate distribution root-posting key posts its roots, both in
dry run until the owner's explicit activation change ("Approve both,
dry_run"). This library is the component that the [distribution
program](../settlement/slopDistribution.md) and the [distributor
funding](./distributionFunding.md) share. It moves nothing.

Amounts are SLOP base units in full-width Amount limbs
([money](../settlement/money.md)). Periods are `YYYYMM`, as the
distribution computes them.

## Story: Bind the distribution to its own distributor, keys and first month

> As the owner, I want the contributor distribution to use its own
> distributor and keys, so that a mistake in one program can never pay from
> the other.

### The binding pins this deployment's own distributor, code hash, owner and poster, apart from the referral program and the fee wallet

The distributor is a second deployment of `ReferralDistributor`, never the
referral program's funded instance at
`0x6A24E993E59cbA950C6F91A964BEF2A5F91227CC`, whose balance, cumulative
claims, spacing and growth cap belong to referrals. Its immutables (SLOP,
the 2,000,000 SLOP growth cap and 27 days) equal the referral instance's;
its runtime code hash differs because the current source changed after the
claim-arithmetic refactor of 19 November 2026 (`5c9e454c5`): the current
source deploys as
`0xf1459dd00cc96dbd1f2ec4a77f8f7bb23fef77966d103efd65dc0fd97eae6bf3`, while
the referral instance's reviewed deployed runtime is
`0xefde415000d56976d6320dc6efd6d1c262eb7a8bcd83e247b708fa11173c10e4`.
Which source to deploy is the owner's open decision (PRD section 9). The
binding pins the hash of this deployment's runtime code read at a finalized
block at or after its deployment block, recorded after deployment, never a
hash taken from the referral instance.
On Robinhood Chain mainnet the token is SLOP
(`0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae`); a Robinhood Chain Testnet
binding names its test token. The owner and the poster differ, and neither
is the fee wallet; the poster is not the referral poster. The poster is
neither the identity attester nor the published human-check dispute
resolver, and the owner is not that resolver, because one stolen key must
never both post distributor roots and attest bindings or settle disputed
deposits. The binding names the attester; on Robinhood Chain mainnet it is
the reviewed escrow factories' identity authority
(`0x31b87d13f9091bc3b8a5cb6f45c8b3cb99ed6d70`, the same address on Base,
Ethereum and Robinhood Chain), and a binding that names no attester is
refused. The resolver is the one the [human-check
terms](../slopbot/humanChecks.md) publish, Base mainnet's for a mainnet
binding and Base Sepolia's for a testnet one; terms that name no resolver
yet have no resolver key in use. Whether the
distributor owner is the same owner key as the referral distributor's is
the owner's custody decision, so the binding does not forbid it. Each post
grows the root by at most 2,000,000 SLOP over the highest live total, the
deployment growth cap the referral program also uses, and posts are at
least 27 days apart.

```quint
import money as M from "../settlement/money"
import referrals as RF from "../settlement/referrals"
import buyback as B from "./buyback"
import buybackDistribution as BD from "./buybackDistribution"
import humanChecks as H from "../slopbot/humanChecks"
type Binding = { distributor: str, network: RF::PostingNetwork, deployBlock: int, codeHash: str, codeHashBlock: int,
  token: str, tokenUnit: M::Amount, owner: str, poster: str, feeWallet: str, referralPoster: str, attester: str,
  disputeResolver: str }
pure val slopToken = "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae"
pure val mainnetAttester = "0x31b87d13f9091bc3b8a5cb6f45c8b3cb99ed6d70"
pure def disputeResolverFor(network: RF::PostingNetwork): str =
  if (network == RF::RobinhoodMainnet) H::baseMainnetTerms.resolver else H::baseSepoliaTerms.resolver
pure val referralDistributorAddress = "0x6A24E993E59cbA950C6F91A964BEF2A5F91227CC"
pure val firstDistributedPeriod = 202612
pure val growthCapTokens = RF::referralPoolTokens
pure val postSpacingSeconds = 27 * 24 * 60 * 60
pure def growthCap(b: Binding): M::Amount = M::multiplyAmounts(b.tokenUnit, M::smallAmount(growthCapTokens))
pure def validBinding(b: Binding): bool = b.distributor != "" and b.distributor != referralDistributorAddress
  and b.distributor != B::deadAddress and b.distributor != b.feeWallet and b.deployBlock > 0
  and b.codeHash != "" and b.codeHashBlock >= b.deployBlock and b.token != ""
  and (b.network == RF::RobinhoodMainnet implies b.token == slopToken)
  and M::validAmount(b.tokenUnit) and M::positiveAmount(b.tokenUnit)
  and b.owner != "" and b.poster != "" and b.feeWallet != "" and b.owner != b.poster
  and b.poster != b.feeWallet and b.owner != b.feeWallet and b.poster != b.referralPoster
  and b.attester != "" and (b.network == RF::RobinhoodMainnet implies b.attester == mainnetAttester)
  and b.poster != b.attester and b.disputeResolver == disputeResolverFor(b.network)
  and b.poster != b.disputeResolver and b.owner != b.disputeResolver
pure def lawPosterApartFromAttesterAndResolver(candidate: Binding): bool =
  validBinding(candidate) implies (candidate.poster != candidate.attester and candidate.poster != candidate.disputeResolver
    and candidate.owner != candidate.disputeResolver)
pure val separationSample: Binding = { distributor: "distributor", network: RF::RobinhoodTestnet, deployBlock: 5,
  codeHash: "code", codeHashBlock: 5, token: "test-token", tokenUnit: List(10), owner: "owner", poster: "poster",
  feeWallet: "fees", referralPoster: "referral-poster", attester: "attester", disputeResolver: disputeResolverFor(RF::RobinhoodTestnet) }
pure val candidateValues = Set(separationSample, { ...separationSample, poster: "attester" }, { ...separationSample, attester: "" },
  { ...separationSample, disputeResolver: "resolver", poster: "resolver" },
  { ...separationSample, network: RF::RobinhoodMainnet, token: slopToken, attester: "attester" },
  { ...separationSample, network: RF::RobinhoodMainnet, token: slopToken, attester: mainnetAttester, poster: mainnetAttester })
```

## Story: File each closed month once and correct it only by a superseding filing

> As a contributor, I want each month's distribution stored once as it was
> computed, so that nothing I was filed can be silently rewritten.

### A month is filed once, in period order, only after it closed and its allocations froze, from December 2026

A month is filed only when it has closed, its allocations are frozen (the
cutoff passed or the owner finalized them), its BUY-13 inputs are complete
and its input digest is recorded. Its close is the pool's contributor share
recorded by the first fee run at most 24 hours after the month ends
(`closeInTime`); a close observed later is never recorded, because the
share would then include SLOP acquired in the next month, so that month and
every later one stay unfiled until the owner decides how to record it. The first filed month is December 2026
(202612), and months file in increasing period order. The month's amount is
the pool's contributor share at the close less everything the current
filings place, so the first filing offers the whole unburned quarter
acquired since 12 November 2026. The contributor share never falls between
filings. The stored record keeps the share, what earlier filings placed,
the month's amount, every entry, the placed total, the carry, the input
digest and the filing time, and a repeat run never adds or replaces one.
An invalid month files nothing.

```quint
type FilingKind = OriginalFiling | CorrectionFiling
type Filed = { period: int, kind: FilingKind, share: M::Amount, placedBefore: M::Amount, total: M::Amount,
  entries: List[BD::Entry], placed: M::Amount, carry: M::Amount, inputDigest: str, filedAt: int, reasonLength: int }
type Filings = { filed: List[Filed], effective: List[Filed], placedTotal: M::Amount, latestShare: M::Amount, latestPeriod: int }
type FilingRequest = { period: int, closed: bool, allocationsFrozen: bool, inputsComplete: bool, share: M::Amount,
  projects: List[BD::ProjectMonth], inputDigest: str, filedAt: int }
pure val noFilings: Filings = { filed: List(), effective: List(), placedTotal: M::zero, latestShare: M::zero, latestPeriod: 0 }
pure val closeLagSeconds = 24 * 60 * 60
pure def closeInTime(periodEnd: int, observedAt: int): bool = observedAt >= periodEnd and observedAt - periodEnd <= closeLagSeconds
pure def filingOf(request: FilingRequest, placedBefore: M::Amount): Filed =
  val total = BD::outstanding(request.share, placedBefore)
  val d = BD::distribute(request.period, total, request.projects)
  { period: request.period, kind: OriginalFiling, share: request.share, placedBefore: placedBefore, total: total,
    entries: d.entries, placed: BD::entriesTotal(d.entries), carry: d.carry, inputDigest: request.inputDigest,
    filedAt: request.filedAt, reasonLength: 0 }
pure def canFileMonth(f: Filings, request: FilingRequest): bool =
  val filing = filingOf(request, f.placedTotal)
  request.period >= firstDistributedPeriod and request.period > f.latestPeriod and request.closed
    and request.allocationsFrozen and request.inputsComplete and request.inputDigest != "" and request.filedAt > 0
    and M::validAmount(request.share) and M::compareAmounts(f.latestShare, request.share) <= 0
    and M::compareAmounts(f.placedTotal, request.share) <= 0
    and BD::validMonth(filing.total, request.projects)
    and M::compareAmounts(filing.placed, filing.total) <= 0
    and M::compareAmounts(M::addAmounts(f.placedTotal, filing.placed), request.share) <= 0
pure def fileMonth(f: Filings, request: FilingRequest): Filings =
  val filing = filingOf(request, f.placedTotal)
  { filed: f.filed.append(filing), effective: f.effective.append(filing),
    placedTotal: M::addAmounts(f.placedTotal, filing.placed), latestShare: request.share, latestPeriod: request.period }
```

### An erroneous filing is corrected only by an owner's superseding filing with a public reason, never by rewriting it

A filing is immutable, and a root is cumulative over every effective
filing, so voiding a root cannot by itself fix a wrong month: the next root
would include the same amounts. The owner may therefore file a correction
for a filed month with a public reason of 20 to 500 characters, from
corrected inputs with a new input digest. The correction keeps the month's
share, earlier placements and amount, and places at most what the filing it
supersedes placed, so everything placed over all months stays within the
contributor share; what it no longer places carries to the next month.
Both records stay in the stored history; the correction becomes the month's
effective filing, from which every later root is built. A correction never
lowers an account below what it has already claimed (the [distribution
program](../settlement/slopDistribution.md) checks that).

```quint
type CorrectionRequest = { period: int, projects: List[BD::ProjectMonth], inputDigest: str, filedAt: int, reasonLength: int }
pure val emptyFiled: Filed = { period: 0, kind: OriginalFiling, share: M::zero, placedBefore: M::zero, total: M::zero,
  entries: List(), placed: M::zero, carry: M::zero, inputDigest: "", filedAt: 0, reasonLength: 0 }
pure def effectiveFor(f: Filings, period: int): Filed = f.effective.foldl(emptyFiled, (found, x) => if (x.period == period) x else found)
pure def correctionOf(f: Filings, correction: CorrectionRequest): Filed =
  val superseded = effectiveFor(f, correction.period)
  val d = BD::distribute(correction.period, superseded.total, correction.projects)
  { ...superseded, kind: CorrectionFiling, entries: d.entries, placed: BD::entriesTotal(d.entries), carry: d.carry,
    inputDigest: correction.inputDigest, filedAt: correction.filedAt, reasonLength: correction.reasonLength }
pure def correctedTotal(f: Filings, correction: CorrectionRequest): M::Amount =
  M::addAmounts(M::subtractAmounts(f.placedTotal, effectiveFor(f, correction.period).placed), correctionOf(f, correction).placed)
pure def canCorrect(f: Filings, correction: CorrectionRequest): bool =
  val superseded = effectiveFor(f, correction.period)
  val corrected = correctionOf(f, correction)
  superseded.period == correction.period and superseded.period >= firstDistributedPeriod
    and correction.reasonLength >= 20 and correction.reasonLength <= 500
    and correction.inputDigest != "" and correction.inputDigest != superseded.inputDigest
    and correction.filedAt > 0 and BD::validMonth(superseded.total, correction.projects)
    and M::compareAmounts(corrected.placed, superseded.placed) <= 0
    and M::compareAmounts(superseded.placed, f.placedTotal) <= 0
    and M::compareAmounts(correctedTotal(f, correction), f.latestShare) <= 0
pure def correct(f: Filings, correction: CorrectionRequest): Filings =
  val corrected = correctionOf(f, correction)
  { ...f, filed: f.filed.append(corrected),
    effective: f.effective.listMap(x => if (x.period == correction.period) corrected else x),
    placedTotal: correctedTotal(f, correction) }
pure def entryAmountFor(entries: List[BD::Entry], actor: int): M::Amount =
  entries.foldl(M::zero, (sum, e) => if (e.actor == actor) M::addAmounts(sum, e.amount) else sum)
pure def cumulativeFor(f: Filings, actor: int): M::Amount =
  f.effective.foldl(M::zero, (sum, x) => M::addAmounts(sum, entryAmountFor(x.entries, actor)))
```

### Laws of stored filings

Every stored filing places at most its month's amount, and everything the
effective filings place stays within the latest contributor share. A
correction never raises its month's placement. A month before December 2026
is never filed.

```quint
pure def lawNoFilingBeforeFirstMonth(f: Filings, request: FilingRequest): bool =
  request.period < firstDistributedPeriod implies not(canFileMonth(f, request))
pure def lawFiledWithinShare(f: Filings, request: FilingRequest): bool =
  canFileMonth(f, request) implies M::compareAmounts(fileMonth(f, request).placedTotal, request.share) <= 0
pure def lawCorrectionNeverRaisesPlacement(f: Filings, correction: CorrectionRequest): bool =
  canCorrect(f, correction) implies
    M::compareAmounts(correctionOf(f, correction).placed, effectiveFor(f, correction.period).placed) <= 0
      and M::compareAmounts(correct(f, correction).placedTotal, f.latestShare) <= 0
pure val fundedMonth: BD::ProjectMonth = { project: "a", reserved: List(0, 0, 5), usdMicro: true, obligationsCreated: true,
  exclusions: List(), contributors: List({ actor: 1, weight: List(3) }, { actor: 2, weight: List(1) }), maintainers: List() }
pure val requestSample: FilingRequest = { period: 202612, closed: true, allocationsFrozen: true, inputsComplete: true,
  share: List(8), projects: List(fundedMonth), inputDigest: "inputs", filedAt: 1 }
pure val fValues = Set(noFilings, fileMonth(noFilings, requestSample))
pure val requestValues = Set(requestSample, { ...requestSample, period: 202611 }, { ...requestSample, allocationsFrozen: false },
  { ...requestSample, period: 202701, share: List(12) })
pure val correctionValues = Set({ period: 202612, projects: List({ ...fundedMonth, contributors: List({ actor: 1, weight: List(1) }) }),
  inputDigest: "corrected", filedAt: 2, reasonLength: 40 },
  { period: 202612, projects: List(fundedMonth), inputDigest: "inputs", filedAt: 2, reasonLength: 40 },
  { period: 202612, projects: List(fundedMonth), inputDigest: "corrected", filedAt: 2, reasonLength: 5 })
```
