# EVM prize vaults

This specification owns the on-chain state of `PrizeFactory` and
`PrizeVault` in `packages/contracts/evm/src/PrizeVault.sol`: sponsor-funded
prize pots over chosen repositories and a fixed window, locked by rule until
the window closes and the awards are committed (operator decision,
6 December 2026). Neither contract has a proxy, an initializer or an upgrade
path, so the rules below are the vault's rules for its whole life. The one
key a vault reads live is the identity authority (held by Slop; it attests
splits and picks and binds wallets), which the factory's registrar can
replace after seven days' notice. One state
holds the factory and the first prize vault it creates. Addresses are
strings, the empty string is the zero address, and `"oldFees"` stands for
`0x8f77C37D8650776bFe73c9b12B15209eE15D9b86`, the escrow factory's fee
recipient. ECDSA and EIP-712 checks are booleans that the chain adapter
verifies: the identity authority's signature over a split or a batch of
picks, and the destination wallet's signature over its binding. A Merkle root
is modeled by the award list it commits to. A failed or inexact token
transfer reverts the whole call. Off-chain scoring, consent and the attester
service stay in [settlement](../settlement/).

## Story: Deploy a prize factory that nobody can upgrade

### The factory is deployed once on Base with USDC or on Robinhood Chain with USDG, with three separate keys and a new fee recipient

`script/DeployPrizeFactory.s.sol` takes the only allowed token from the
chain: USDC on Base (8453), USDG on Robinhood Chain (4663), and refuses every
other chain. The registrar, identity authority and fee recipient are nonzero
and pairwise distinct, the fee recipient is never the escrow factory's, and
the binding delay is from zero through 14 days. The fee recipient and the
binding delay are immutable and copied into every vault. The registrar may
later allow or disallow tokens for new prizes; an existing prize keeps its
token.

```quint
import money as M from "../settlement/money"
type AwardRule = Split | SponsorPicks
type Entry = { actor: int, gross: int, source: int }
type Award = { source: int, actor: int, gross: int, fee: int, committedAt: int, paid: bool, reclaimed: bool }
type Binding = { actor: int, version: int, activatesAt: int, cancelled: bool, paidVersion: int, cancels: int }
type SplitState = { round: int, entries: List[Entry], total: int, proposedAt: int, objected: bool, committed: bool }
type Prize = { now: int, deployed: bool, registrar: str, identity: str, pendingIdentity: str, identityEffectiveAt: int,
  feeRecipient: str, bindingDelay: int, allowedTokens: Set[str],
  created: bool, owner: str, token: str, windowStart: int, windowEnd: int, payoutDeadline: int, rule: AwardRule,
  stated: int, free: int, deposited: int, reservedPrincipal: int, reservedFees: int, paid: int, payoutFees: int,
  grossWithdrawn: int, withdrawalFees: int, accruedFees: int, claimedFees: int, ownerRefunded: int,
  balance: int, unsolicited: int, awards: List[Award], bindings: List[Binding], split: SplitState,
  objections: int, picksBatches: int }
pure val day = 86400
pure val oldFeeRecipient = "oldFees"
pure val maxFactoryBindingDelay = 14 * day
pure val minPayoutPeriod = 14 * day
pure val maxPayoutPeriod = 90 * day
pure val splitReview = 72 * 3600
pure val backstop = 90 * day
pure val unclaimedAfter = 365 * day
pure val rotationDelay = 7 * day
pure val maxEntries = 200
pure val maxCancels = 3
pure val noSplit: SplitState = { round: 0, entries: List(), total: 0, proposedAt: 0, objected: false, committed: false }
pure val initial: Prize = { now: 1, deployed: false, registrar: "", identity: "", pendingIdentity: "",
  identityEffectiveAt: 0, feeRecipient: "", bindingDelay: 0, allowedTokens: Set(),
  created: false, owner: "", token: "", windowStart: 0, windowEnd: 0, payoutDeadline: 0, rule: Split,
  stated: 0, free: 0, deposited: 0, reservedPrincipal: 0, reservedFees: 0, paid: 0, payoutFees: 0,
  grossWithdrawn: 0, withdrawalFees: 0, accruedFees: 0, claimedFees: 0, ownerRefunded: 0,
  balance: 0, unsolicited: 0, awards: List(), bindings: List(), split: noSplit, objections: 0, picksBatches: 0 }
pure def stablecoinOf(chain: int): str = if (chain == 8453) "usdc" else if (chain == 4663) "usdg" else ""
pure def canDeployFactory(p: Prize, chain: int, registrar: str, identity: str, feeRecipient: str, delay: int): bool =
  not(p.deployed) and stablecoinOf(chain) != "" and registrar != "" and identity != "" and feeRecipient != ""
    and registrar != identity and registrar != feeRecipient and identity != feeRecipient
    and feeRecipient != oldFeeRecipient and delay >= 0 and delay <= maxFactoryBindingDelay
pure def deployFactory(p: Prize, chain: int, registrar: str, identity: str, feeRecipient: str, delay: int): Prize =
  { ...p, deployed: true, registrar: registrar, identity: identity, feeRecipient: feeRecipient, bindingDelay: delay,
    allowedTokens: Set(stablecoinOf(chain)) }
pure def alwaysFeeRecipientNew(p: Prize): bool = p.deployed implies
  (p.feeRecipient != "" and p.feeRecipient != oldFeeRecipient and p.bindingDelay >= 0
    and p.bindingDelay <= maxFactoryBindingDelay and not(p.allowedTokens.contains("")))
pure def alwaysUndeployedEmpty(p: Prize): bool = not(p.deployed) implies
  (not(p.created) and p.registrar == "" and p.identity == "" and p.feeRecipient == "" and p.pendingIdentity == "")
pure def canTick(p: Prize, timestamp: int): bool = timestamp > p.now
pure def tick(p: Prize, timestamp: int): Prize = { ...p, now: timestamp }
pure def alwaysClockStarted(p: Prize): bool = p.now > 0
```

### The registrar allows or disallows a token for new prizes at any time

`setAllowedToken` is the registrar's and refuses the zero address. It never
touches an existing prize.

```quint
pure def canSetAllowedToken(p: Prize, token: str, allowed: bool, by: str): bool =
  p.deployed and by == p.registrar and token != ""
pure def setAllowedToken(p: Prize, token: str, allowed: bool, by: str): Prize =
  { ...p, allowedTokens: if (allowed) p.allowedTokens.union(Set(token)) else p.allowedTokens.exclude(Set(token)) }
pure def sometimesTokenDisallowed(p: Prize): bool = p.created and not(p.allowedTokens.contains(p.token))
```

### No call changes a deployed factory's fee recipient, delay or registrar, or a vault's owner, token, window or rule

There is no upgrade, initializer or setter for these values: the vault reads
the fee recipient and binding delay from the factory once, in its
constructor. A bug is fixed by deploying a new factory for new prizes. The
token allowlist is not among them: it governs only new prizes, and an
existing prize keeps its token.

```quint
pure def stepTermsFixed(before: Prize, after: Prize): bool =
  (before.deployed implies (after.feeRecipient == before.feeRecipient and after.bindingDelay == before.bindingDelay
    and after.registrar == before.registrar))
  and (before.created implies (after.owner == before.owner and after.token == before.token
    and after.windowStart == before.windowStart and after.windowEnd == before.windowEnd
    and after.payoutDeadline == before.payoutDeadline and after.rule == before.rule and after.stated == before.stated))
```

### The registrar replaces the identity authority only after seven days, and the three keys stay distinct

`proposeIdentityAuthority` names one replacement that is neither the current
authority, the registrar nor the fee recipient; anyone executes it once
seven days have passed, and only the registrar withdraws it. A pending
rotation lifts the owner's cancel cap, so a compromised authority cannot pin
a bad binding while it waits.

```quint
pure def canProposeIdentityAuthority(p: Prize, successor: str, by: str): bool =
  p.deployed and by == p.registrar and successor != "" and successor != p.identity and successor != p.registrar
    and successor != p.feeRecipient and p.pendingIdentity == ""
pure def proposeIdentityAuthority(p: Prize, successor: str, by: str): Prize =
  { ...p, pendingIdentity: successor, identityEffectiveAt: p.now + rotationDelay }
pure def canCancelIdentityRotation(p: Prize, by: str): bool = p.deployed and by == p.registrar and p.pendingIdentity != ""
pure def cancelIdentityRotation(p: Prize, by: str): Prize = { ...p, pendingIdentity: "", identityEffectiveAt: 0 }
pure def canExecuteIdentityRotation(p: Prize): bool = p.pendingIdentity != "" and p.now >= p.identityEffectiveAt
pure def executeIdentityRotation(p: Prize): Prize =
  { ...p, identity: p.pendingIdentity, pendingIdentity: "", identityEffectiveAt: 0 }
pure def alwaysKeysSeparate(p: Prize): bool = p.deployed implies
  (p.registrar != "" and p.registrar != p.identity and p.registrar != p.feeRecipient and p.identity != p.feeRecipient and p.identity != ""
    and p.pendingIdentity != p.registrar and p.pendingIdentity != p.feeRecipient)
pure def stepIdentityChangesOnlyAfterNotice(before: Prize, after: Prize): bool =
  after.identity != before.identity implies
    (not(before.deployed) or (before.pendingIdentity == after.identity and before.now >= before.identityEffectiveAt))
pure def alwaysRotationNoticed(p: Prize): bool = p.pendingIdentity != "" implies p.identityEffectiveAt > 0
pure def sometimesIdentityRotated(p: Prize): bool = p.deployed and p.identity == "nextAttester"
```

## Story: Create and fund a prize pot

### The caller becomes the owner of a prize over an allowed token whose payout deadline falls 14 to 90 days after the window

```quint
pure def canCreatePrize(p: Prize, token: str, windowStart: int, windowEnd: int, payoutDeadline: int,
  rule: AwardRule, stated: int, by: str): bool =
  p.deployed and not(p.created) and by != "" and p.allowedTokens.contains(token) and windowEnd > windowStart and stated > 0
    and payoutDeadline >= windowEnd + minPayoutPeriod and payoutDeadline <= windowEnd + maxPayoutPeriod
pure def createPrize(p: Prize, token: str, windowStart: int, windowEnd: int, payoutDeadline: int,
  rule: AwardRule, stated: int, by: str): Prize =
  { ...p, created: true, owner: by, token: token, windowStart: windowStart, windowEnd: windowEnd,
    payoutDeadline: payoutDeadline, rule: rule, stated: stated }
pure def alwaysPrizeWellFormed(p: Prize): bool = p.created implies
  (p.deployed and p.owner != "" and p.token != "" and p.windowEnd > p.windowStart and p.stated > 0
    and p.payoutDeadline >= p.windowEnd + minPayoutPeriod and p.payoutDeadline <= p.windowEnd + maxPayoutPeriod)
pure def alwaysUncreatedEmpty(p: Prize): bool = not(p.created) implies
  (p.deposited == 0 and p.balance == 0 and p.awards.length() == 0 and p.split.round == 0 and p.bindings.length() == 0)
```

### Anyone deposits the exact amount until the window ends, and a deposit gives no refund right

A token deposit needs an exact balance increase, so a fee-on-transfer token
reverts. Deposits close when the window ends. A direct transfer raises the
token balance but credits nothing.

```quint
pure def canDeposit(p: Prize, amount: int, transferExact: bool): bool =
  p.created and p.now < p.windowEnd and amount > 0 and transferExact
pure def deposit(p: Prize, amount: int, transferExact: bool): Prize =
  { ...p, free: p.free + amount, deposited: p.deposited + amount, balance: p.balance + amount }
pure def canTransferIn(p: Prize, amount: int): bool = p.created and amount > 0
pure def transferIn(p: Prize, amount: int): Prize = { ...p, balance: p.balance + amount, unsolicited: p.unsolicited + amount }
pure def stepDepositsCloseAtWindowEnd(before: Prize, after: Prize): bool =
  after.deposited > before.deposited implies before.now < before.windowEnd
pure def sometimesFunded(p: Prize): bool = p.created and p.deposited >= p.stated
```

### Every credited unit stays in exactly one bucket and the token balance covers them all

```quint
pure def unpaidPrincipal(awards: List[Award]): int =
  awards.foldl(0, (s, a) => if (a.paid or a.reclaimed) s else s + a.gross - a.fee)
pure def unpaidFees(awards: List[Award]): int = awards.foldl(0, (s, a) => if (a.paid or a.reclaimed) s else s + a.fee)
pure def alwaysConserved(p: Prize): bool = p.deposited == p.free + p.reservedPrincipal + p.reservedFees
  + p.paid + p.payoutFees + p.grossWithdrawn
pure def alwaysBalanceCovers(p: Prize): bool = p.balance == p.free + p.reservedPrincipal + p.reservedFees
  + p.accruedFees + p.unsolicited
pure def alwaysFeesAccounted(p: Prize): bool = p.accruedFees + p.claimedFees == p.payoutFees + p.withdrawalFees
  and p.ownerRefunded + p.withdrawalFees == p.grossWithdrawn
pure def alwaysReservedMatchesAwards(p: Prize): bool =
  p.reservedPrincipal == unpaidPrincipal(p.awards) and p.reservedFees == unpaidFees(p.awards)
pure def alwaysNonnegative(p: Prize): bool = p.free >= 0 and p.deposited >= 0 and p.reservedPrincipal >= 0
  and p.reservedFees >= 0 and p.paid >= 0 and p.payoutFees >= 0 and p.grossWithdrawn >= 0 and p.withdrawalFees >= 0
  and p.accruedFees >= 0 and p.claimedFees >= 0 and p.ownerRefunded >= 0 and p.balance >= 0 and p.unsolicited >= 0
```

## Story: Award the pot only after the window closes

### An award list commits each source once, from free funds, with the 2% fee taken from its gross

Every award of a split or a batch of picks needs a positive actor, gross and
source not used before; the list's total must fit the free balance, and the
whole list commits or nothing does. Each award's fee is the ordinary 2%,
rounded up once.

```quint
pure val noAward: Award = { source: 0, actor: 0, gross: 0, fee: 0, committedAt: 0, paid: false, reclaimed: false }
pure def awardFor(awards: List[Award], source: int): Award =
  awards.foldl(noAward, (found, a) => if (a.source == source) a else found)
pure def withAward(awards: List[Award], updated: Award): List[Award] =
  awards.foldl(List(), (acc, a) => acc.append(if (a.source == updated.source) updated else a))
pure def totalOf(entries: List[Entry]): int = entries.foldl(0, (s, e) => s + e.gross)
pure def recordable(entries: List[Entry], p: Prize): bool =
  entries.length() > 0 and entries.length() <= maxEntries and totalOf(entries) <= p.free
    and entries.every(e => e.actor > 0 and e.gross > 0 and e.source > 0
      and entries.select(o => o.source == e.source).length() == 1 and awardFor(p.awards, e.source).actor == 0)
pure def recorded(entries: List[Entry], p: Prize): Prize = entries.foldl(p, (q, e) =>
  { ...q, free: q.free - e.gross, reservedPrincipal: q.reservedPrincipal + e.gross - M::ordinaryFee(e.gross),
    reservedFees: q.reservedFees + M::ordinaryFee(e.gross),
    awards: q.awards.append({ source: e.source, actor: e.actor, gross: e.gross, fee: M::ordinaryFee(e.gross),
      committedAt: q.now, paid: false, reclaimed: false }) })
pure def alwaysAwardsWellFormed(p: Prize): bool = p.awards.every(a =>
  p.awards.select(o => o.source == a.source).length() == 1 and a.actor > 0 and a.gross > 0 and a.source > 0
    and a.fee == M::ordinaryFee(a.gross) and a.committedAt >= p.windowEnd and a.committedAt <= p.now
    and not(a.paid and a.reclaimed))
pure def stepNoAwardBeforeWindowEnd(before: Prize, after: Prize): bool =
  after.awards.length() > before.awards.length() implies (before.created and before.now >= before.windowEnd)
```

### Anyone proposes the identity authority's attested split once the window has ended and before the backstop

`proposeSplit` is for a split pot. It takes the authority's signature over
the list's root, total, count (at most 200) and the next round. The total
must fit the free balance. A new round is accepted only when none exists or
the last one was objected.

```quint
pure def splitPending(p: Prize): bool = p.split.round > 0 and not(p.split.objected) and not(p.split.committed)
pure def canProposeSplit(p: Prize, entries: List[Entry], total: int, attested: bool): bool =
  p.created and p.rule == Split and p.now >= p.windowEnd and p.now < p.windowEnd + backstop
    and entries.length() > 0 and entries.length() <= maxEntries and total > 0 and total <= p.free
    and (p.split.round == 0 or (p.split.objected and not(p.split.committed))) and attested
pure def proposeSplit(p: Prize, entries: List[Entry], total: int, attested: bool): Prize =
  { ...p, split: { round: p.split.round + 1, entries: entries, total: total, proposedAt: p.now, objected: false,
    committed: false } }
pure def alwaysSplitWellFormed(p: Prize): bool = p.split.round > 0 implies
  (p.rule == Split and p.split.proposedAt >= p.windowEnd and p.split.proposedAt <= p.now and p.split.total > 0
    and not(p.split.objected and p.split.committed))
pure def sometimesSplitProposed(p: Prize): bool = p.split.round > 0
```

### The sponsor objects to one split proposal per vault, during its 72-hour review

```quint
pure def canObjectSplit(p: Prize, by: str): bool =
  p.created and by == p.owner and splitPending(p) and p.objections == 0 and p.now < p.split.proposedAt + splitReview
pure def objectSplit(p: Prize, by: str): Prize = { ...p, split: { ...p.split, objected: true }, objections: 1 }
pure def alwaysOneObjection(p: Prize): bool = p.objections >= 0 and p.objections <= 1
  and (p.split.objected implies p.objections == 1)
pure def sometimesObjected(p: Prize): bool = p.objections == 1
```

### Anyone commits the proposed split once its 72-hour review has passed without an objection

`commitSplit` takes the exact proposed list; its sum must equal the signed
total. An objected round never commits.

```quint
pure def canCommitSplit(p: Prize, entries: List[Entry]): bool =
  p.created and splitPending(p) and p.now >= p.split.proposedAt + splitReview and entries == p.split.entries
    and totalOf(entries) == p.split.total and recordable(entries, p)
pure def commitSplit(p: Prize, entries: List[Entry]): Prize =
  val q = recorded(entries, p)
  { ...q, split: { ...q.split, committed: true } }
pure def stepSplitCommitsAfterReview(before: Prize, after: Prize): bool =
  (after.split.committed and not(before.split.committed)) implies
    (not(before.split.objected) and before.now >= before.split.proposedAt + splitReview)
pure def sometimesSplitCommitted(p: Prize): bool = p.split.committed
```

### The sponsor commits attested picks only between the window end and the payout deadline

`commitPicks` is for a sponsor-picks pot. Each batch of at most 200 awards
carries the identity authority's signature over its root, total, count and
the next consecutive batch number.

```quint
pure def canCommitPicks(p: Prize, entries: List[Entry], batch: int, attested: bool, by: str): bool =
  p.created and by == p.owner and p.rule == SponsorPicks and p.now >= p.windowEnd and p.now < p.payoutDeadline
    and batch == p.picksBatches + 1 and attested and recordable(entries, p)
pure def commitPicks(p: Prize, entries: List[Entry], batch: int, attested: bool, by: str): Prize =
  val q = recorded(entries, p)
  { ...q, picksBatches: batch }
pure def stepPicksBeforePayoutDeadline(before: Prize, via: str, after: Prize): bool =
  after.picksBatches > before.picksBatches implies
    (via == "commitPicks" and before.rule == SponsorPicks and before.now >= before.windowEnd
      and before.now < before.payoutDeadline)
pure def stepAwardsOnlyBySplitOrPicks(before: Prize, via: str, after: Prize): bool =
  after.awards.length() > before.awards.length() implies (via == "commitSplit" or via == "commitPicks")
pure def alwaysPicksOnlyOnPicksPots(p: Prize): bool = p.picksBatches > 0 implies p.rule == SponsorPicks
pure def sometimesPicksCommitted(p: Prize): bool = p.picksBatches > 0
```

## Story: Pay awards and release what is left

### The identity authority binds a wallet that co-signed the exact binding, and the sponsor cannot cancel one before the payout deadline

`cancelBinding` is the owner's, only after the payout deadline, only for the
latest unpaid uncancelled version inside its review or commit window, and
at most three times between payments unless a rotation is pending.

```quint
pure val noBinding: Binding = { actor: 0, version: 0, activatesAt: 0, cancelled: false, paidVersion: 0, cancels: 0 }
pure def bindingFor(bs: List[Binding], actor: int): Binding =
  bs.foldl(noBinding, (found, b) => if (b.actor == actor) b else found)
pure def withBinding(bs: List[Binding], b: Binding): List[Binding] =
  if (bs.some(x => x.actor == b.actor)) bs.foldl(List(), (acc, x) => acc.append(if (x.actor == b.actor) b else x))
  else bs.append(b)
pure def lastCommittedAt(awards: List[Award], actor: int): int =
  awards.foldl(0, (t, a) => if (a.actor == actor and a.committedAt > t) a.committedAt else t)
pure def canBindDestination(p: Prize, actor: int, walletSigned: bool, by: str): bool =
  p.created and by == p.identity and actor > 0 and walletSigned
pure def bindDestination(p: Prize, actor: int, walletSigned: bool, by: str): Prize =
  val old = bindingFor(p.bindings, actor)
  { ...p, bindings: withBinding(p.bindings, { ...old, actor: actor, version: old.version + 1, activatesAt: p.now,
    cancelled: false }) }
pure def canCancelBinding(p: Prize, actor: int, by: str): bool =
  val b = bindingFor(p.bindings, actor)
  val committed = lastCommittedAt(p.awards, actor)
  p.created and by == p.owner and p.now >= p.payoutDeadline and b.version > 0 and not(b.cancelled)
    and b.version != b.paidVersion
    and (p.now < b.activatesAt + p.bindingDelay or (committed != 0 and p.now < committed + p.bindingDelay))
    and (p.pendingIdentity != "" or b.cancels < maxCancels)
pure def cancelBinding(p: Prize, actor: int, by: str): Prize =
  val b = bindingFor(p.bindings, actor)
  { ...p, bindings: withBinding(p.bindings, { ...b, cancelled: true,
    cancels: if (p.pendingIdentity != "") b.cancels else b.cancels + 1 }) }
pure def stepNoCancelWhileLocked(before: Prize, via: str, after: Prize): bool =
  via == "cancelBinding" implies before.now >= before.payoutDeadline
pure def alwaysBindingsWellFormed(p: Prize): bool = p.bindings.every(b =>
  p.bindings.select(o => o.actor == b.actor).length() == 1 and b.actor > 0 and b.version > 0
    and b.paidVersion >= 0 and b.paidVersion <= b.version and b.cancels >= 0 and b.cancels <= maxCancels
    and b.activatesAt > 0 and b.activatesAt <= p.now)
```

### Anyone pays a matured award to its actor's latest uncancelled binding

The caller chooses neither the amount nor the destination. The net goes to
the binding and the fee accrues.

```quint
pure def canPay(p: Prize, source: int): bool =
  val a = awardFor(p.awards, source)
  val b = bindingFor(p.bindings, a.actor)
  p.created and a.actor != 0 and not(a.paid) and not(a.reclaimed) and p.now >= a.committedAt + p.bindingDelay
    and b.version > 0 and not(b.cancelled) and p.now >= b.activatesAt
pure def pay(p: Prize, source: int): Prize =
  val a = awardFor(p.awards, source)
  val b = bindingFor(p.bindings, a.actor)
  val net = a.gross - a.fee
  { ...p, awards: withAward(p.awards, { ...a, paid: true }),
    bindings: withBinding(p.bindings, { ...b, paidVersion: b.version, cancels: 0 }),
    reservedPrincipal: p.reservedPrincipal - net, reservedFees: p.reservedFees - a.fee, paid: p.paid + net,
    payoutFees: p.payoutFees + a.fee, accruedFees: p.accruedFees + a.fee, balance: p.balance - net }
pure def sometimesPaid(p: Prize): bool = p.paid > 0
```

### The sponsor withdraws nothing while the pot is locked

Free funds return to the owner, less the 2% fee, only after the payout
deadline with no split pending, or in any case from the window end plus 90
days. Reserved and accrued funds never return this way.

```quint
pure def withdrawable(p: Prize): bool =
  p.now >= p.windowEnd + backstop or (p.now >= p.payoutDeadline and not(splitPending(p)))
pure def canWithdrawUnused(p: Prize, gross: int, by: str): bool =
  p.created and by == p.owner and gross > 0 and gross <= p.free and withdrawable(p)
pure def withdrawUnused(p: Prize, gross: int, by: str): Prize =
  val fee = M::ordinaryFee(gross)
  { ...p, free: p.free - gross, grossWithdrawn: p.grossWithdrawn + gross, withdrawalFees: p.withdrawalFees + fee,
    accruedFees: p.accruedFees + fee, ownerRefunded: p.ownerRefunded + gross - fee, balance: p.balance - (gross - fee) }
pure def stepNoWithdrawalWhileLocked(before: Prize, after: Prize): bool =
  after.grossWithdrawn > before.grossWithdrawn implies withdrawable(before)
pure def lawBackstopReleases(p: Prize): bool = p.now >= p.windowEnd + backstop implies withdrawable(p)
pure def lawPendingSplitHoldsUntilBackstop(p: Prize): bool =
  (splitPending(p) and p.now < p.windowEnd + backstop) implies not(withdrawable(p))
pure def sometimesWithdrawn(p: Prize): bool = p.grossWithdrawn > 0
pure def sometimesWithdrawnAtBackstop(p: Prize): bool = p.grossWithdrawn > 0 and splitPending(p)
```

### An award unpaid for 365 days after its commit returns to free funds by the sponsor's call and is never paid

```quint
pure def canReclaimAward(p: Prize, source: int, by: str): bool =
  val a = awardFor(p.awards, source)
  p.created and by == p.owner and a.actor != 0 and not(a.paid) and not(a.reclaimed)
    and p.now >= a.committedAt + unclaimedAfter
pure def reclaimAward(p: Prize, source: int, by: str): Prize =
  val a = awardFor(p.awards, source)
  { ...p, awards: withAward(p.awards, { ...a, reclaimed: true }), free: p.free + a.gross,
    reservedPrincipal: p.reservedPrincipal - (a.gross - a.fee), reservedFees: p.reservedFees - a.fee }
pure def stepReclaimAfterAYear(before: Prize, after: Prize): bool = after.awards.every(a =>
  not(a.reclaimed) or awardFor(before.awards, a.source).reclaimed
    or (before.now >= a.committedAt + unclaimedAfter and not(a.paid)))
pure def stepReclaimedNeverPaid(before: Prize, after: Prize): bool = after.awards.every(a =>
  not(awardFor(before.awards, a.source).reclaimed) or (a.reclaimed and not(a.paid)))
pure def sometimesReclaimed(p: Prize): bool = p.awards.some(a => a.reclaimed)
```

### Anyone moves accrued fees to the factory's fee recipient

Only this call depends on the fee recipient, which is the one fixed at the
factory and never the escrow factory's.

```quint
pure def canClaimFees(p: Prize): bool = p.created and p.accruedFees > 0
pure def claimFees(p: Prize): Prize =
  { ...p, claimedFees: p.claimedFees + p.accruedFees, balance: p.balance - p.accruedFees, accruedFees: 0 }
pure def sometimesFeesClaimed(p: Prize): bool = p.claimedFees > 0
```

### Simulation samples cover both chains, both rules, the lock, the review and the backstop

These sets bound simulation only. The window ends at 1,000; the samples reach
the review end, both payout deadlines, the backstop and a year after it.

```quint
pure val chainValues = Set(8453, 4663, 1)
pure val registrarValues = Set("registrar", "attester")
pure val identityValues = Set("attester", "registrar")
pure val feeRecipientValues = Set("fees", "oldFees", "attester")
pure val delayValues = Set(0, 86400, 1209601)
pure val successorValues = Set("nextAttester", "registrar", "fees")
pure val byValues = Set("sponsor", "registrar", "attester", "nextAttester", "other")
pure val tokenValues = Set("usdc", "usdg", "other", "")
pure val windowStartValues = Set(1, 2000)
pure val windowEndValues = Set(1000)
pure val payoutDeadlineValues = Set(1210600, 7777000, 8641000)
pure val ruleValues = Set(Split, SponsorPicks)
pure val statedValues = Set(0, 100)
pure val amountValues = Set(54, 100)
pure val transferExactValues = Set(true, false)
pure val totalValues = Set(54, 50, 200)
pure val entriesValues = Set(List(),
  List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
  List({ actor: 1, gross: 50, source: 12 }),
  List({ actor: 1, gross: 50, source: 13 }, { actor: 1, gross: 50, source: 13 }))
pure val batchValues = Set(1, 2)
pure val attestedValues = Set(true, false)
pure val actorValues = Set(1, 2)
pure val walletSignedValues = Set(true, false)
pure val sourceValues = Set(10, 11, 12)
pure val grossValues = Set(0, 46, 50, 100)
pure val timestampValues = Set(500, 1000, 260200, 1210600, 7777000, 39400000)
pure val weight_deposit = 4
pure val weight_proposeSplit = 4
pure val weight_commitSplit = 4
pure val weight_commitPicks = 4
pure val weight_bindDestination = 4
pure val weight_pay = 5
pure val weight_tick = 3
pure val eval_witness_sometimesSplitCommitted = (
  ("deployFactory", 8453, "registrar", "attester", "fees", 0, "other"),
  ("createPrize", "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), 54, true, "other"),
  ("tick", 260200, "other"),
  ("commitSplit", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "other"))
pure val eval_witness_sometimesPaid = (
  ("deployFactory", 4663, "registrar", "attester", "fees", 0, "other"),
  ("createPrize", "usdg", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List({ actor: 1, gross: 50, source: 12 }), 50, true, "other"),
  ("tick", 260200, "other"),
  ("commitSplit", List({ actor: 1, gross: 50, source: 12 }), "other"),
  ("bindDestination", 1, true, "attester"),
  ("pay", 12, "other"))
pure val eval_witness_sometimesObjected = (
  ("deployFactory", 8453, "registrar", "attester", "fees", 0, "other"),
  ("createPrize", "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List({ actor: 1, gross: 50, source: 12 }), 50, true, "other"),
  ("objectSplit", "sponsor"))
pure val eval_witness_sometimesWithdrawnAtBackstop = (
  ("deployFactory", 8453, "registrar", "attester", "fees", 0, "other"),
  ("createPrize", "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List({ actor: 1, gross: 50, source: 12 }), 54, true, "other"),
  ("tick", 7777000, "other"),
  ("withdrawUnused", 46, "sponsor"))
pure val eval_witness_sometimesPicksCommitted = (
  ("deployFactory", 4663, "registrar", "attester", "fees", 0, "other"),
  ("createPrize", "usdg", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("commitPicks", List({ actor: 1, gross: 50, source: 12 }), 1, true, "sponsor"))
pure val eval_witness_sometimesReclaimed = (
  ("deployFactory", 4663, "registrar", "attester", "fees", 0, "other"),
  ("createPrize", "usdg", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("commitPicks", List({ actor: 1, gross: 50, source: 12 }), 1, true, "sponsor"),
  ("tick", 39400000, "other"),
  ("reclaimAward", 12, "sponsor"))
pure val eval_witness_sometimesTokenDisallowed = (
  ("deployFactory", 8453, "registrar", "attester", "fees", 0, "other"),
  ("createPrize", "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("setAllowedToken", "usdc", false, "registrar"))
pure val eval_witness_sometimesIdentityRotated = (
  ("deployFactory", 8453, "registrar", "attester", "fees", 0, "other"),
  ("proposeIdentityAuthority", "nextAttester", "registrar"),
  ("tick", 1210600, "other"),
  ("executeIdentityRotation", "other"))
```
