# SLOP contributor distribution claims

Operator decision, 14 December 2026: the contributor distribution is
withdrawn. The [purchase pool](../fees/buybackPool.md) burns half of all acquired
SLOP and its contributor share is always zero, so every month's amount is
zero, and `SLOP_DISTRIBUTION_MODE` is `off` in production and staging. This
specification records the withdrawn design; nothing it describes moves SLOP.

Owner decision, 11 December 2026 ("Approve both, dry_run"): the contributor
share of acquired SLOP is claimed from a second deployment of the reviewed
[distributor contract](./referralDistributor.md), funded just in time by
the Robinhood Chain fee wallet ([distributor
funding](../fees/distributionFunding.md)) and rooted by a new distribution
root-posting key separate from the referral poster. Both stayed in dry run
and are off in production since the operator decision of 22 December 2026:
no month closes, files or roots while off, and neither may turn live without
the owner's explicit activation change. The first distributed month
is December 2026, including the unburned quarter acquired since
12 November 2026. PRD section 6 (BUY-13 to BUY-18) governs.

This program reuses the referral program by binding, not by copy. The
contract model is `referralDistributor` unchanged; posting, uncertain
attempts, gas holds, claims, voids and the claims cache are the
[root publication](./referralPublication.md) rules applied to this
program's own [binding](../fees/distributionFilings.md), poster, files and
pins; the activation facts are the [referral activation
control](./referrals.md) read through the mapping below. Only what differs
is stated here: stored monthly filings in place of accruals, provisional
pins while in dry run, the newest postable tree in place of the oldest,
the funding interlock and the watcher's placement. Each program has its own
D1 tables, keys, files and distributor address.

## Story: Keep the distribution in dry run until the owner activates it

> As the owner, I want the distribution computed, filed and checked in dry
> run before any key can fund or root it, so that I can see every month
> before SLOP moves.

### The mode is off, dry run or live, and live is the referral program's Posting

`SLOP_DISTRIBUTION_MODE` is `off`, `dry_run` or `live`: production
`off`, staging `off`; a missing or other value is a configuration
error, never off and never enabled. The referral program names the same three modes
`Off`, `DryRun` and `Posting`; `postingMode` maps them one to one, so `live`
is `Posting`, and the posting rules ask the referral activation control
(`mayPostOn`, `alwaysActivationReady`) about this program through that
mapping. The owner's 11 December approval stands for the referral
control's reactivation approval, the recorded binding for its token, the
owner's recorded activation for its funding line, and this program's
watcher for its watcher. Only the owner changes the mode. A dry run starts
from off, only in production. Live comes only from a dry run, after the
binding, an operating independent watcher and the owner's activation
evidence are recorded; it counts an activation. Off is always reachable and
keeps every record. The release may select staging only before anything
was filed.

```quint
import money as M from "./money"
import referrals as RF from "./referrals"
import referralAccrual as A from "./referralAccrual"
import referralDistributor as D from "./referralDistributor"
import referralPublication as RP from "./referralPublication"
import runtime as FR from "../fees/runtime"
import distributionFilings as DF from "../fees/distributionFilings"
import distributionFunding as F from "../fees/distributionFunding"
import buyback as B from "../fees/buyback"
type WatchHost = ScheduledWorkflow | SettlementWorker | FeeWorker
type Watcher = { operator: str, host: WatchHost, holdsSigningKey: bool, heartbeatBlock: int }
type WalletEvidence = { actor: int, wallet: str, payable: bool, finalizedBlock: int }
type Pin = { actor: int, wallet: str, block: int }
type Tree = { id: int, period: int, live: bool, entries: List[A::RootEntry], total: M::Amount, digest: str, finalizedBlock: int }
type Program = { mode: FR::Mode, environment: FR::Environment, approved: bool, binding: DF::Binding, bound: bool,
  watcher: Watcher, watcherOperating: bool, activated: bool, activations: int, filings: DF::Filings, finalizedBlock: int,
  provisional: List[Pin], pins: List[Pin], trees: List[Tree], publication: RP::Publication }
pure val noWatcher: Watcher = { operator: "", host: SettlementWorker, holdsSigningKey: false, heartbeatBlock: 0 }
pure val initial: Program = { mode: FR::Off, environment: FR::Production, approved: true, binding: F::unbound, bound: false,
  watcher: noWatcher, watcherOperating: false, activated: false, activations: 0, filings: DF::noFilings, finalizedBlock: 0,
  provisional: List(), pins: List(), trees: List(), publication: RP::initial }
pure def postingMode(mode: FR::Mode): RF::ReferralMode =
  if (mode == FR::Live) RF::Posting else if (mode == FR::DryRun) RF::DryRun else RF::Off
pure def asReferral(p: Program): RF::Referral = { mode: postingMode(p.mode), reactivationApproved: p.approved,
  tokenExists: p.bound, fundingFinalized: p.activated, watcherOperating: p.watcherOperating,
  poster: p.binding.poster, watcher: p.watcher.operator, activations: p.activations }
pure def validWatcher(w: Watcher, b: DF::Binding): bool = w.operator != "" and w.operator != b.poster
  and w.operator != b.feeWallet and w.operator != b.owner and w.host == ScheduledWorkflow and not(w.holdsSigningKey)
  and w.heartbeatBlock > 0
pure def canSelectStaging(p: Program, by: str): bool = by == "release" and p.environment == FR::Production
  and p.mode == FR::Off and p.filings.filed.length() == 0
pure def selectStaging(p: Program, by: str): Program = { ...p, environment: FR::Staging }
pure def canSetMode(p: Program, mode: FR::Mode, by: str): bool = by == "owner" and mode != p.mode
  and (if (mode == FR::DryRun) p.mode == FR::Off and p.approved and p.environment == FR::Production
    else if (mode == FR::Live) p.mode == FR::DryRun and p.approved and p.bound and p.activated and p.watcherOperating
      and validWatcher(p.watcher, p.binding) and p.environment == FR::Production
    else true)
pure def setMode(p: Program, mode: FR::Mode, by: str): Program =
  { ...p, mode: mode, activations: if (mode == FR::Live) p.activations + 1 else p.activations }
pure def canRecordBinding(p: Program, binding: DF::Binding, by: str): bool =
  by == "owner" and not(p.bound) and not(p.watcherOperating) and p.mode != FR::Live and DF::validBinding(binding)
pure def recordBinding(p: Program, binding: DF::Binding, by: str): Program = { ...p, binding: binding, bound: true }
pure def canRecordActivation(p: Program, by: str): bool = by == "owner" and p.mode == FR::DryRun and p.bound
  and p.watcherOperating and not(p.activated)
pure def recordActivation(p: Program, by: str): Program = { ...p, activated: true }
pure def lawModesMapOneToOne(mode: FR::Mode): bool =
  (postingMode(mode) == RF::Posting iff mode == FR::Live) and (postingMode(mode) == RF::DryRun iff mode == FR::DryRun)
    and (postingMode(mode) == RF::Off iff mode == FR::Off)
pure def alwaysStagingOff(p: Program): bool = p.environment == FR::Staging implies p.mode == FR::Off
pure def alwaysLiveReady(p: Program): bool = p.mode == FR::Live implies
  p.bound and p.activated and p.watcherOperating and validWatcher(p.watcher, p.binding) and p.environment == FR::Production
    and RF::alwaysActivationReady(asReferral(p))
pure def alwaysBindingValid(p: Program): bool = p.bound implies DF::validBinding(p.binding)
pure def stepBindingFixed(before: Program, after: Program): bool = before.bound implies (after.bound and after.binding == before.binding)
pure def sometimesDryRun(p: Program): bool = p.mode == FR::DryRun
pure def sometimesStaging(p: Program): bool = p.environment == FR::Staging
```

### The independent watcher runs apart from every key holder

The watcher reads every published tree file from the public site, never
from D1, checks each file's bytes against its published digest, recomputes
its Merkle root and total, and requires every finalized root the
distributor posted to equal a published live tree's root and total, like
the [referral watcher](./referralWatch.md), bound to this program's
distributor address and deployment block. It also fails on a distributor
owner other than the binding's, a pending owner, a poster other than the
binding's, an owner equal to the poster, a root posted before live
activation and a latest live root the balance and claims do not cover. It is independent only when it runs as its own
scheduled repository workflow, outside the settlement Worker that holds the
distribution poster secret and outside the fee Worker that holds the
fee-wallet key, holds no signing key, and is operated by someone other
than the poster, the fee wallet and the distributor owner, with a recorded
heartbeat. A watcher inside either Worker is refused, so one compromise
cannot both post a wrong root and silence its detection. Only the owner
starts it, never while live.

```quint
pure def canStartWatcher(p: Program, watcher: Watcher, by: str): bool =
  by == "owner" and p.bound and p.mode != FR::Live and validWatcher(watcher, p.binding)
pure def startWatcher(p: Program, watcher: Watcher, by: str): Program = { ...p, watcher: watcher, watcherOperating: true }
pure def alwaysWatcherIndependent(p: Program): bool = p.watcherOperating implies validWatcher(p.watcher, p.binding)
```

## Story: File each closed month once and build claim trees from finalized wallets

> As a contributor, I want my filed SLOP to reach the wallet I bound,
> without a dry run locking me to a wallet before any contract exists.

### The Worker files each closed month once; the owner alone files a correction, which never lowers an account below what it claimed

Filing and correction follow the [stored filings](../fees/distributionFilings.md):
the Worker files each closed, frozen month from December 2026 once, in
period order, in dry run and live alike. Only the owner files a
correction, and a correction that would leave any account's cumulative
amount below what it already claimed is refused, because paid SLOP cannot
be clawed back. Once any root is posted, that check reads a fresh claims
cache: the owner's correction first refreshes the claims from the
finalized distributor, and a correction while the cache is stale is
refused, so a claim the cache has not yet seen cannot be undercut.

```quint
pure def canFileMonth(p: Program, request: DF::FilingRequest, by: str): bool =
  by == "worker" and p.mode != FR::Off and DF::canFileMonth(p.filings, request)
pure def fileMonth(p: Program, request: DF::FilingRequest, by: str): Program = { ...p, filings: DF::fileMonth(p.filings, request) }
pure def canCorrectMonth(p: Program, correction: DF::CorrectionRequest, by: str): bool =
  by == "owner" and p.mode != FR::Off and DF::canCorrect(p.filings, correction)
    and (p.publication.roots.length() == 0 or p.publication.cacheFresh)
    and p.publication.claims.every(c => M::compareAmounts(DF::cumulativeFor(DF::correct(p.filings, correction), c.actor), c.cumulative) >= 0)
pure def correctMonth(p: Program, correction: DF::CorrectionRequest, by: str): Program = { ...p, filings: DF::correct(p.filings, correction) }
pure def alwaysFiledWithinShare(p: Program): bool = M::compareAmounts(p.filings.placedTotal, p.filings.latestShare) <= 0
pure def alwaysFilingsFromFirstMonth(p: Program): bool = p.filings.filed.every(x => x.period >= DF::firstDistributedPeriod)
pure def stepFilingsRetained(before: Program, after: Program): bool = before.filings.filed.every(x => after.filings.filed.includes(x))
pure def sometimesFiled(p: Program): bool = p.filings.filed.length() > 0
pure def sometimesCorrected(p: Program): bool = p.filings.filed.some(x => x.kind == DF::CorrectionFiling)
```

### A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live

The Worker builds each tree from the D1 wallet registry's effective,
payable Robinhood Chain wallet record of each account, read when the tree is
built and stamped with the distributor's last observed finalized block; the
registry, not the chain, is that record's authority. A live pin keeps the
record's claim identifier and digest and is written only while that record
is still the account's effective wallet, so every lifetime pin can be
audited against the registry record that justified it. When new accounts share an address, the lowest GitHub actor
ID takes it; an address already pinned to another account is withheld; an
account already pinned keeps its pin whatever its current wallet. In dry
run every pin is provisional: it is rebuilt from current finalized evidence
at each build and binds nothing, because the distributor is not yet live. Only
a live build adds lifetime pins, which then hold for this distributor's
whole life, including after a void. A tree lists each pinned account once
with its cumulative amount over every effective filing; an account without
a pin keeps its filed amount, unrooted, and enters a later tree once it has
one. A tree's total never exceeds what the filings place, and a live tree
never gives an account less than it already claimed. The Worker
observes finalized blocks and builds trees only once the distributor's
binding is recorded, so every tree, dry run included, is stamped with a
finalized block of the distributor's own chain; without a binding it does
neither. The Worker builds a
tree only after it has observed a finalized block, never an empty tree, and
only when its period, mode or entries differ from the latest tree's, so a
repeated run over the same inputs adds nothing. Trees are immutable
and published like the [referral files](./referralFiles.md), as raw files
of this program; a dry-run tree is marked as such.

```quint
pure def newPin(base: List[Pin], wallets: List[WalletEvidence], w: WalletEvidence, block: int): bool =
  w.payable and w.wallet != "" and w.actor > 0 and w.finalizedBlock > 0 and w.finalizedBlock <= block
    and not(base.some(b => b.actor == w.actor or b.wallet == w.wallet))
    and not(wallets.some(o => o.payable and o.wallet == w.wallet and o.actor < w.actor and o.finalizedBlock > 0 and o.finalizedBlock <= block))
pure def pinsFrom(base: List[Pin], wallets: List[WalletEvidence], block: int): List[Pin] =
  base.concat(wallets.select(w => newPin(base, wallets, w, block)).listMap(w => { actor: w.actor, wallet: w.wallet, block: w.finalizedBlock }))
pure def pinsUnique(pins: List[Pin]): bool = pins.every(pin => pin.wallet != "" and pin.actor > 0
  and pins.select(o => o.actor == pin.actor).length() == 1 and pins.select(o => o.wallet == pin.wallet).length() == 1)
pure def treeEntries(f: DF::Filings, pins: List[Pin]): List[A::RootEntry] =
  pins.select(pin => M::positiveAmount(DF::cumulativeFor(f, pin.actor)))
    .listMap(pin => { actor: pin.actor, wallet: pin.wallet, amount: DF::cumulativeFor(f, pin.actor) })
pure def amountIn(entries: List[A::RootEntry], actor: int): M::Amount =
  entries.foldl(M::zero, (found, e) => if (e.actor == actor) e.amount else found)
pure def entryPinned(pins: List[Pin], e: A::RootEntry): bool = pins.some(pin => pin.actor == e.actor and pin.wallet == e.wallet)
pure def sameAsLatest(p: Program, entries: List[A::RootEntry]): bool = p.trees.length() > 0
  and p.trees[p.trees.length() - 1].period == p.filings.latestPeriod and p.trees[p.trees.length() - 1].live == (p.mode == FR::Live)
  and RP::sameEntries(p.trees[p.trees.length() - 1].entries, entries)
pure def canObserveFinalized(p: Program, block: int, by: str): bool = by == "worker" and p.bound and block > p.finalizedBlock
pure def observeFinalized(p: Program, block: int, by: str): Program = { ...p, finalizedBlock: block }
pure def canBuildTree(p: Program, id: int, wallets: List[WalletEvidence], digest: str, by: str): bool =
  val pins = pinsFrom(p.pins, wallets, p.finalizedBlock)
  val entries = treeEntries(p.filings, pins)
  by == "worker" and p.mode != FR::Off and p.bound and (p.mode == FR::Live implies p.activations > 0)
    and p.filings.effective.length() > 0 and id > 0 and p.trees.every(t => t.id < id)
    and digest != "" and wallets.every(w => wallets.select(o => o.actor == w.actor).length() == 1)
    and p.finalizedBlock > 0 and entries.length() > 0 and not(sameAsLatest(p, entries))
    and pinsUnique(pins) and entries.every(e => entryPinned(pins, e) and e.wallet != "")
    and M::compareAmounts(A::entriesTotal(entries), p.filings.placedTotal) <= 0
    and (p.mode == FR::Live implies p.publication.claims.every(c => M::compareAmounts(amountIn(entries, c.actor), c.cumulative) >= 0))
pure def buildTree(p: Program, id: int, wallets: List[WalletEvidence], digest: str, by: str): Program =
  val pins = pinsFrom(p.pins, wallets, p.finalizedBlock)
  val entries = treeEntries(p.filings, pins)
  val tree = { id: id, period: p.filings.latestPeriod, live: p.mode == FR::Live, entries: entries,
    total: A::entriesTotal(entries), digest: digest, finalizedBlock: p.finalizedBlock }
  if (p.mode == FR::Live) { ...p, pins: pins, provisional: List(), trees: p.trees.append(tree) }
  else { ...p, provisional: pins, trees: p.trees.append(tree) }
pure def alwaysPinsOnlyOnceLive(p: Program): bool = p.pins.length() > 0 implies p.activations > 0
pure def alwaysPinsUnique(p: Program): bool = pinsUnique(p.pins)
pure def alwaysLiveTreesPinned(p: Program): bool = p.trees.every(t => t.live implies t.entries.every(e => entryPinned(p.pins, e)))
pure def alwaysTreeTotals(p: Program): bool = p.trees.every(t => t.total == A::entriesTotal(t.entries))
pure def stepPinsRetained(before: Program, after: Program): bool = before.pins.every(pin => after.pins.includes(pin))
pure def stepTreesRetained(before: Program, after: Program): bool = before.trees.every(t => after.trees.includes(t))
pure def sometimesDryRunTree(p: Program): bool = p.trees.some(t => not(t.live) and t.entries.length() > 0)
pure def sometimesLiveTree(p: Program): bool = p.trees.some(t => t.live)
```

## Story: Post the newest funded tree within the growth cap and let members claim it

> As a contributor, I want a delayed month to catch up in the next root,
> and I want to claim from my own wallet as soon as a root is posted.

### The poster posts the newest live tree that fits the growth cap, only once no funding transfer for it is open

Each tree is cumulative, so the poster posts the newest live tree not yet
posted whose total fits within the distributor's highest live total plus
its growth cap; a delay therefore catches up in one post instead of lagging
a month behind for ever. A tree above that cap waits; posting it needs a
new deployment or a split that the owner decides. Posting needs live mode,
every activation fact through the referral control, the binding's network,
token, owner and poster on the finalized distributor, the poster as signer,
the referral publication's checks (`canPostRoot`, voids acknowledged, the
tree at least what was claimed, each account at least its claim) and no
open funding transfer for that tree in the fee journal: the poster refuses
while a funding row for that root is unsettled, and `canPostRoot` itself
refuses a tree the balance and claims do not cover. Journaling, sending,
uncertain retransmission, finalization, failures, claims, voids, void
acknowledgement and the claims cache are the referral publication's rules
on this program's publication record; journaling rechecks the funding
interlock and that the prepared tree is still the newest postable tree, so
a newer tree built after the root was signed refuses the journal instead
of recording one tree's identity with another tree's root. A prepared root
that no attempt has journaled lives only in the Worker run that prepared
it: a run whose journal is refused, or that stops before journaling,
discards it without a write, so before the first journaled post the
publication returns to unposted, and the next run prepares the newest
postable tree again. A root whose journaled post failed stays prepared from
its journal and is not discarded. [Distributor funding](../fees/distributionFunding.md) funds
the same tree the poster would post (`fundingTree`): in live mode exactly
`postable`, in dry run the newest dry-run tree within the same cap, so the
funding journal's tree identifier is the poster's. The distribution poster's gas ceilings are the referral
poster's: 0.0002 ETH per transaction and 0.002 ETH per UTC day, its own
budget, paused above either and retaining uncertain attempts.

```quint
pure val emptyTree: Tree = { id: 0, period: 0, live: false, entries: List(), total: M::zero, digest: "", finalizedBlock: 0 }
pure def lastRootId(p: Program): int = p.publication.roots.foldl(0, (highest, root) => if (root.id > highest) root.id else highest)
pure def postable(p: Program, chain: D::Distributor): Tree = p.trees.foldl(emptyTree, (found, t) =>
  if (t.live and t.id > lastRootId(p) and M::compareAmounts(t.total, M::addAmounts(D::highWater(chain), chain.epochCap)) <= 0) t else found)
pure def provisionalTree(p: Program, chain: D::Distributor): Tree = p.trees.foldl(emptyTree, (found, t) =>
  if (not(t.live) and t.id > lastRootId(p) and M::compareAmounts(t.total, M::addAmounts(D::highWater(chain), chain.epochCap)) <= 0) t else found)
pure def fundingTree(p: Program, chain: D::Distributor): Tree =
  if (p.mode == FR::Live) postable(p, chain) else provisionalTree(p, chain)
pure def lawFundingFundsThePostedTree(p: Program, chain: D::Distributor): bool =
  p.mode == FR::Live implies fundingTree(p, chain) == postable(p, chain)
pure def canPrepare(p: Program, chain: D::Distributor, merkleRoot: str, rootVerified: bool, signer: str,
  network: RF::PostingNetwork, funding: F::Funding, by: str): bool =
  val tree = postable(p, chain)
  val pub = p.publication
  by == "worker" and p.mode == FR::Live and p.activated and tree.id > 0 and tree.live
    and p.trees.some(t => t.live and t.id == tree.id and M::equalAmounts(t.total, tree.total))
    and pub.phase == RP::Idle and not(pub.postingPaused)
    and RF::mayPostOn(asReferral(p), network) and RF::alwaysActivationReady(asReferral(p))
    and network == p.binding.network and (pub.token == "" or network == pub.network)
    and chain.token == p.binding.token and (pub.token == "" or chain.token == pub.token)
    and M::equalAmounts(chain.tokenUnit, p.binding.tokenUnit)
    and chain.owner == p.binding.owner and chain.poster == p.binding.poster and signer == p.binding.poster
    and rootVerified and chain.epochs.length() == pub.roots.length()
    and pub.roots.every(root => not(root.voided) or root.voidAcknowledged)
    and D::canPostRoot(chain, chain.epochs.length(), merkleRoot, tree.total, signer)
    and M::compareAmounts(tree.total, RP::totalClaimed(pub)) >= 0
    and tree.entries.every(e => M::compareAmounts(e.amount, RP::claimedFor(pub, e.actor)) >= 0)
    and funding.binding == p.binding and not(F::fundingOpenFor(funding, tree.id))
pure def prepare(p: Program, chain: D::Distributor, merkleRoot: str, rootVerified: bool, signer: str,
  network: RF::PostingNetwork, funding: F::Funding, by: str): Program =
  val tree = postable(p, chain)
  { ...p, publication: { ...p.publication, phase: RP::Prepared, token: chain.token, tokenUnit: chain.tokenUnit,
    network: network, activated: true, pins: p.pins.listMap(pin => { actor: pin.actor, wallet: pin.wallet, authorized: true }),
    prepared: { id: tree.id, epoch: chain.epochs.length(), merkleRoot: merkleRoot, period: tree.period,
      sourceDigest: tree.digest, entries: tree.entries, total: tree.total, height: 0, voided: false, sealed: false,
      voidAcknowledged: false } } }
pure def canJournal(p: Program, attempt: int, gas: int, chain: D::Distributor, signer: str, funding: F::Funding, by: str): bool =
  by == "worker" and p.mode == FR::Live and signer == p.binding.poster and funding.binding == p.binding
    and not(F::fundingOpenFor(funding, p.publication.prepared.id))
    and postable(p, chain).id == p.publication.prepared.id
    and RP::canJournal(p.publication, asReferral(p), attempt, gas, chain, signer)
pure def journal(p: Program, attempt: int, gas: int, chain: D::Distributor, signer: str, funding: F::Funding, by: str): Program =
  { ...p, publication: RP::journal(p.publication, asReferral(p), attempt, gas, chain, signer) }
pure def canDiscardPrepared(p: Program, by: str): bool = by == "worker" and RP::canDiscardPrepared(p.publication)
  and not(p.publication.attempts.some(a => a.root == p.publication.prepared.id))
pure def discardPrepared(p: Program, by: str): Program =
  val pub = RP::discardPrepared(p.publication)
  { ...p, publication: if (pub.attempts.length() > 0) pub
    else { ...pub, token: RP::initial.token, tokenUnit: RP::initial.tokenUnit, network: RP::initial.network,
      pins: List(), activated: RP::initial.activated } }
pure def canSubmit(p: Program, by: str): bool = by == "worker" and RP::canSubmit(p.publication, asReferral(p))
pure def submit(p: Program, by: str): Program = { ...p, publication: RP::submit(p.publication, asReferral(p)) }
pure def canLoseObservation(p: Program, by: str): bool = by == "worker" and RP::canLoseObservation(p.publication)
pure def loseObservation(p: Program, by: str): Program = { ...p, publication: RP::loseObservation(p.publication) }
pure def canRetransmit(p: Program, by: str): bool = by == "worker" and RP::canRetransmit(p.publication, asReferral(p))
pure def retransmit(p: Program, by: str): Program = { ...p, publication: RP::retransmit(p.publication, asReferral(p)) }
pure def canObserveDay(p: Program, day: int, by: str): bool = by == "worker" and RP::canObserveDay(p.publication, day)
pure def observeDay(p: Program, day: int, by: str): Program = { ...p, publication: RP::observeDay(p.publication, day) }
pure def canSetPostingPaused(p: Program, paused: bool, by: str): bool = RP::canSetPostingPaused(p.publication, paused, by)
pure def setPostingPaused(p: Program, paused: bool, by: str): Program = { ...p, publication: RP::setPostingPaused(p.publication, paused, by) }
pure def canFinalize(p: Program, rootReceipt: RP::RootReceipt, by: str): bool = by == "worker" and RP::canFinalize(p.publication, rootReceipt)
pure def finalize(p: Program, rootReceipt: RP::RootReceipt, by: str): Program = { ...p, publication: RP::finalize(p.publication, rootReceipt) }
pure def canFinalizeFailure(p: Program, attempt: int, receipt: int, actualGas: int, settledDay: int, finalized: bool, succeeded: bool, by: str): bool =
  by == "worker" and RP::canFinalizeFailure(p.publication, attempt, receipt, actualGas, settledDay, finalized, succeeded)
pure def finalizeFailure(p: Program, attempt: int, receipt: int, actualGas: int, settledDay: int, finalized: bool, succeeded: bool, by: str): Program =
  { ...p, publication: RP::finalizeFailure(p.publication, attempt, receipt, actualGas, settledDay, finalized, succeeded) }
pure def alwaysPreparedIsLiveTree(p: Program): bool = p.publication.phase != RP::Idle implies
  p.trees.some(t => t.live and t.id == p.publication.prepared.id and M::equalAmounts(t.total, p.publication.prepared.total))
pure def sometimesPrepared(p: Program): bool = p.publication.phase == RP::Prepared
```

### A member claims from the pinned wallet at once; the owner voids only before the first claim, and a correction feeds the next tree

Claims follow the referral publication: the active root's leaf for the
account's pinned wallet, paid immediately, its exact difference above what
it already claimed, sealing the root. The owner may void only the latest
unsealed root; an observed void halts new posts until an operator
acknowledges it, and the next tree, built from the effective filings after
any correction, replaces it. Paid SLOP cannot be clawed back, and there is
no guaranteed intervention window. The owner's rescue after 365 days ends
the program.

```quint
pure def canClaim(p: Program, claimReceipt: RP::ClaimReceipt, by: str): bool = by == "worker" and RP::canClaim(p.publication, claimReceipt)
pure def claim(p: Program, claimReceipt: RP::ClaimReceipt, by: str): Program = { ...p, publication: RP::claim(p.publication, claimReceipt) }
pure def canVoidRoot(p: Program, rootId: int, receipt: int, height: int, finalized: bool, by: str): bool =
  RP::canVoidRoot(p.publication, rootId, receipt, height, finalized, by)
pure def voidRoot(p: Program, rootId: int, receipt: int, height: int, finalized: bool, by: str): Program =
  { ...p, publication: RP::voidRoot(p.publication, rootId, receipt, height, finalized, by) }
pure def canAcknowledgeVoid(p: Program, rootId: int, by: str): bool = RP::canAcknowledgeVoid(p.publication, rootId, by)
pure def acknowledgeVoid(p: Program, rootId: int, by: str): Program = { ...p, publication: RP::acknowledgeVoid(p.publication, rootId, by) }
pure def canRefreshCache(p: Program, paused: bool, finalized: bool, by: str): bool = by == "worker" and RP::canRefreshCache(p.publication, paused, finalized)
pure def refreshCache(p: Program, paused: bool, finalized: bool, by: str): Program =
  { ...p, publication: RP::refreshCache(p.publication, paused, finalized) }
pure def sometimesClaimed(p: Program): bool = p.publication.claims.length() > 0
pure def sometimesVoided(p: Program): bool = p.publication.roots.some(root => root.voided)
```

### A member's row says computed, claimable or claimed, and never claimable before live

The signed-in member's row on Payouts shows the cumulative SLOP filed for
the account, what it claimed and its state. Filed amounts are "Computed,
not yet claimable" until the program is live and the account's leaf is in
a posted root; a stale or unknown claims cache shows no claimable amount,
and a read failure is an error, never zero.

```quint
type MemberState = NotFiled | ComputedNotClaimable | Claimable | ClaimedAll | ClaimsUnknown
type MemberRow = { state: MemberState, filed: M::Amount, claimed: M::Amount, claimable: M::Amount }
pure def memberRow(p: Program, actor: int, stale: bool): MemberRow =
  val filed = DF::cumulativeFor(p.filings, actor)
  val view = RP::claimableFor(p.publication, actor)
  val claimed = RP::claimedFor(p.publication, actor)
  val base = { state: ComputedNotClaimable, filed: filed, claimed: claimed, claimable: M::zero }
  if (not(M::positiveAmount(filed))) { state: NotFiled, filed: M::zero, claimed: claimed, claimable: M::zero }
  else if (p.mode != FR::Live) base
  else if (stale or not(view.known)) { ...base, state: ClaimsUnknown }
  else if (M::positiveAmount(view.amount)) { ...base, state: Claimable, claimable: view.amount }
  else if (M::positiveAmount(claimed) and M::compareAmounts(claimed, filed) >= 0) { ...base, state: ClaimedAll }
  else base
pure def lawClaimableOnlyWhenLive(p: Program, actor: int, stale: bool): bool =
  memberRow(p, actor, stale).state == Claimable implies (p.mode == FR::Live and not(stale))
```

### Simulation samples

These sets bound simulation only.

```quint
pure val bindingSample: DF::Binding = F::bindingSample
pure val watcherSample: Watcher = { operator: "watcher", host: ScheduledWorkflow, holdsSigningKey: false, heartbeatBlock: 3 }
pure val walletSample: WalletEvidence = { actor: 1, wallet: "wallet", payable: true, finalizedBlock: 1 }
pure val chainSample: D::Distributor = { ...D::initial, configured: true, token: "test-token", tokenUnit: List(10),
  epochCap: List(0, 0, 0, 2), owner: "owner", poster: "poster", now: 1, deployedAt: 1, lastUnpausedAt: 1,
  balance: List(1), deposited: List(1), paid: List(0), rescued: List(0), depositReceipts: List(1) }
pure val fundingSample: F::Funding = { ...F::initial, binding: bindingSample, bound: true }
pure val rootReceiptSample: RP::RootReceipt = { attempt: 1, rootId: 1, epoch: 0, merkleRoot: "merkle",
  entries: List({ actor: 1, wallet: "wallet", amount: List(1) }), total: List(1), receipt: 1, height: 1, actualGas: 0,
  settledDay: 1, finalized: true, succeeded: true }
pure val claimSample: RP::ClaimReceipt = { actor: 1, wallet: "wallet", cumulative: List(1), rootId: 1, transferred: List(1),
  receipt: 2, height: 2, finalized: true }
pure val byValues = Set("owner", "operator", "worker", "release")
pure val modeValues = Set(FR::Off, FR::DryRun, FR::Live)
pure val bindingValues = Set(bindingSample, { ...bindingSample, distributor: DF::referralDistributorAddress })
pure val watcherValues = Set(watcherSample, { ...watcherSample, host: SettlementWorker }, { ...watcherSample, operator: "poster" })
pure val blockValues = Set(1)
pure val requestValues = Set(DF::requestSample, { ...DF::requestSample, period: 202611 })
pure val correctionValues = Set({ period: 202612, projects: List({ ...DF::fundedMonth, contributors: List({ actor: 1, weight: List(1) }) }),
  inputDigest: "corrected", filedAt: 2, reasonLength: 40 }, { period: 202612, projects: List(DF::fundedMonth), inputDigest: "inputs", filedAt: 2, reasonLength: 40 })
pure val idValues = Set(1)
pure val walletsValues = Set(List(walletSample), List(walletSample, { actor: 2, wallet: "wallet", payable: true, finalizedBlock: 9 }))
pure val digestValues = Set("digest")
pure val chainValues = Set(chainSample)
pure val merkleRootValues = Set("merkle")
pure val rootVerifiedValues = Set(true)
pure val signerValues = Set("poster", "wrong")
pure val networkValues = Set(RF::RobinhoodTestnet)
pure val fundingValues = Set(fundingSample, { ...fundingSample, current: { tx: 7, root: 1, amount: List(1), phase: B::Submitted } })
pure val attemptValues = Set(1)
pure val gasValues = Set(1)
pure val dayValues = Set(2)
pure val pausedValues = Set(true, false)
pure val rootReceiptValues = Set(rootReceiptSample)
pure val receiptValues = Set(3)
pure val actualGasValues = Set(0)
pure val settledDayValues = Set(1)
pure val finalizedValues = Set(true)
pure val succeededValues = Set(false)
pure val claimReceiptValues = Set(claimSample)
pure val rootIdValues = Set(1)
pure val heightValues = Set(2)
pure val actorValues = Set(1)
pure val staleValues = Set(true, false)
pure val pValues = Set(initial)
pure val eval_witness_sometimesCorrected = (
  ("setMode", FR::DryRun, "owner"),
  ("fileMonth", DF::requestSample, "worker"),
  ("correctMonth", { period: 202612, projects: List({ ...DF::fundedMonth, contributors: List({ actor: 1, weight: List(1) }) }),
    inputDigest: "corrected", filedAt: 2, reasonLength: 40 }, "owner"))
pure val eval_witness_sometimesDryRunTree = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"))
pure val eval_witness_canPrepare = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"))
pure val eval_witness_canJournal = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"))
pure val eval_witness_canDiscardPrepared = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("discardPrepared", "worker"))
pure val eval_witness_canSubmit = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"))
pure val eval_witness_canLoseObservation = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("loseObservation", "worker"))
pure val eval_witness_canRetransmit = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("loseObservation", "worker"),
  ("retransmit", "worker"))
pure val eval_witness_canFinalize = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("finalize", rootReceiptSample, "worker"))
pure val eval_witness_canFinalizeFailure = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("finalizeFailure", 1, 3, 0, 1, true, false, "worker"))
pure val eval_witness_canVoidRoot = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("finalize", rootReceiptSample, "worker"),
  ("voidRoot", 1, 3, 2, true, "owner"))
pure val eval_witness_canAcknowledgeVoid = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("finalize", rootReceiptSample, "worker"),
  ("voidRoot", 1, 3, 2, true, "owner"),
  ("acknowledgeVoid", 1, "operator"))
pure val eval_witness_canClaim = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("finalize", rootReceiptSample, "worker"),
  ("claim", claimSample, "worker"))
pure val eval_witness_sometimesLiveTree = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"))
pure val eval_witness_sometimesPrepared = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"))
pure val eval_witness_sometimesVoided = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("finalize", rootReceiptSample, "worker"),
  ("voidRoot", 1, 3, 2, true, "owner"))
pure val eval_witness_sometimesClaimed = (
  ("setMode", FR::DryRun, "owner"),
  ("recordBinding", bindingSample, "owner"),
  ("startWatcher", watcherSample, "owner"),
  ("recordActivation", "owner"),
  ("setMode", FR::Live, "owner"),
  ("observeFinalized", 1, "worker"),
  ("fileMonth", DF::requestSample, "worker"),
  ("buildTree", 1, List(walletSample), "digest", "worker"),
  ("prepare", chainSample, "merkle", true, "poster", RF::RobinhoodTestnet, fundingSample, "worker"),
  ("journal", 1, 1, chainSample, "poster", fundingSample, "worker"),
  ("submit", "worker"),
  ("finalize", rootReceiptSample, "worker"),
  ("claim", claimSample, "worker"))
```
