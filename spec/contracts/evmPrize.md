# EVM prize vaults

This specification owns the on-chain state of `PrizeFactory`,
`PrizeVault` and `PrizeVaultDeployer` in
`packages/contracts/evm/src/PrizeVault.sol`: sponsor-funded
prize pots over chosen repositories and a fixed window, locked by rule until
the window closes and the awards are committed (operator decision,
6 December 2026). None of the three contracts has a proxy, an initializer or
an upgrade path, so the rules below are the vault's rules for its whole life,
and a vault is created only through its factory's deployer. A vault
reads two keys live from its factory, both held by Slop: the identity
authority, which only binds wallets, and the split signer, which only
attests splits and batches of picks. The factory's registrar can replace
either, or hand its own role to a successor, after seven days' notice, can
freeze bindings, splits, picks and payments in every vault at once, and can
void splits and bindings while frozen (security reviews, 6 December 2026). It
decides who signs splits, so it is the root of trust for split pots and must
be a multisig. One
state holds the factory and the first prize vault it creates; other vaults
appear only as the owner-scoped prize IDs they take. Addresses are
strings, the empty string is the zero address, and `"oldFees"` stands for
`0x8f77C37D8650776bFe73c9b12B15209eE15D9b86`, the escrow factory's fee
recipient. ECDSA and EIP-712 checks are booleans that the chain adapter
verifies: the split signer's signature over a split or a batch of picks,
and the destination wallet's signature over its binding. A Merkle root
is modeled by the award list it commits to. A failed or inexact token
transfer reverts the whole call. Off-chain scoring, consent and the attester
service stay in [settlement](../settlement/).

## Story: Deploy a prize factory that nobody can upgrade

### The factory is deployed once on Base with USDC or on Robinhood Chain with USDG, with four separate keys and a new fee recipient

`script/DeployPrizeFactory.s.sol` takes the only allowed token from the
chain: USDC on Base (8453), USDG on Robinhood Chain (4663), and refuses every
other chain. The registrar, identity authority, split signer and fee
recipient are nonzero and pairwise distinct, the registrar is a contract (the
script refuses an address with no code, so it must be a Safe), the fee
recipient is never the escrow factory's, and
the binding delay is from zero through 14 days. The fee recipient and the
binding delay are immutable and copied into every vault. The registrar may
later allow or disallow tokens for new prizes; an existing prize keeps its
token.

```quint
import money as M from "../settlement/money"
type AwardRule = Split | SponsorPicks
type Entry = { actor: int, gross: int, source: int }
type Award = { source: int, actor: int, gross: int, fee: int, committedAt: int, paid: bool, reclaimed: bool }
type Binding = { actor: int, version: int, activatesAt: int, cancelled: bool, prior: int, paidVersion: int,
  cancels: int }
type Chunk = { index: int, entries: List[Entry], committed: bool }
type SplitState = { round: int, chunks: List[Chunk], total: int, proposedAt: int, objected: bool, committed: bool,
  voided: bool }
type PrizeKey = { owner: str, id: int }
type Prize = { now: int, deployed: bool, registrar: str, pendingRegistrar: str, registrarEffectiveAt: int,
  identity: str, pendingIdentity: str, identityEffectiveAt: int,
  splitSigner: str, pendingSplitSigner: str, splitSignerEffectiveAt: int, frozen: bool,
  feeRecipient: str, bindingDelay: int, allowedTokens: Set[str], prizeIds: List[PrizeKey], prizeId: int,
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
pure val rebindDelay = 3 * day
pure val maxChunkEntries = 50
pure val maxChunks = 10
pure val maxCancels = 3
pure val never = 9007199254740991
pure val noSplit: SplitState = { round: 0, chunks: List(), total: 0, proposedAt: 0, objected: false, committed: false,
  voided: false }
pure val initial: Prize = { now: 1, deployed: false, registrar: "", pendingRegistrar: "", registrarEffectiveAt: 0,
  identity: "", pendingIdentity: "",
  identityEffectiveAt: 0, splitSigner: "", pendingSplitSigner: "", splitSignerEffectiveAt: 0, frozen: false,
  feeRecipient: "", bindingDelay: 0, allowedTokens: Set(), prizeIds: List(), prizeId: 0,
  created: false, owner: "", token: "", windowStart: 0, windowEnd: 0, payoutDeadline: 0, rule: Split,
  stated: 0, free: 0, deposited: 0, reservedPrincipal: 0, reservedFees: 0, paid: 0, payoutFees: 0,
  grossWithdrawn: 0, withdrawalFees: 0, accruedFees: 0, claimedFees: 0, ownerRefunded: 0,
  balance: 0, unsolicited: 0, awards: List(), bindings: List(), split: noSplit, objections: 0, picksBatches: 0 }
pure def stablecoinOf(chain: int): str = if (chain == 8453) "usdc" else if (chain == 4663) "usdg" else ""
pure def canDeployFactory(p: Prize, chain: int, registrar: str, identity: str, signer: str, feeRecipient: str,
  delay: int): bool =
  not(p.deployed) and stablecoinOf(chain) != "" and registrar != "" and identity != "" and signer != ""
    and feeRecipient != "" and registrar != identity and registrar != signer and registrar != feeRecipient
    and identity != signer and identity != feeRecipient and signer != feeRecipient
    and feeRecipient != oldFeeRecipient and delay >= 0 and delay <= maxFactoryBindingDelay
pure def deployFactory(p: Prize, chain: int, registrar: str, identity: str, signer: str, feeRecipient: str,
  delay: int): Prize =
  { ...p, deployed: true, registrar: registrar, identity: identity, splitSigner: signer, feeRecipient: feeRecipient,
    bindingDelay: delay, allowedTokens: Set(stablecoinOf(chain)) }
pure def alwaysFeeRecipientNew(p: Prize): bool = p.deployed implies
  (p.feeRecipient != "" and p.feeRecipient != oldFeeRecipient and p.bindingDelay >= 0
    and p.bindingDelay <= maxFactoryBindingDelay and not(p.allowedTokens.contains("")))
pure def alwaysUndeployedEmpty(p: Prize): bool = not(p.deployed) implies
  (not(p.created) and p.registrar == "" and p.pendingRegistrar == "" and p.identity == "" and p.feeRecipient == ""
    and p.pendingIdentity == ""
    and p.splitSigner == "" and p.pendingSplitSigner == "" and not(p.frozen) and p.prizeIds.length() == 0)
pure def canTick(p: Prize, timestamp: int): bool = timestamp > p.now and timestamp < never - rebindDelay
pure def tick(p: Prize, timestamp: int): Prize = { ...p, now: timestamp }
pure def alwaysClockStarted(p: Prize): bool = p.now > 0 and p.now < never - rebindDelay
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

### No call changes a deployed factory's fee recipient or delay, or a vault's owner, token, window or rule

There is no upgrade, initializer or setter for these values: the vault reads
the fee recipient and binding delay from the factory once, in its
constructor. A bug is fixed by deploying a new factory for new prizes. The
token allowlist is not among them: it governs only new prizes, and an
existing prize keeps its token.

```quint
pure def stepTermsFixed(before: Prize, after: Prize): bool =
  (before.deployed implies (after.feeRecipient == before.feeRecipient and after.bindingDelay == before.bindingDelay))
  and (before.created implies (after.owner == before.owner and after.token == before.token
    and after.windowStart == before.windowStart and after.windowEnd == before.windowEnd
    and after.payoutDeadline == before.payoutDeadline and after.rule == before.rule and after.stated == before.stated
    and after.prizeId == before.prizeId))
```

### The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct

`proposeIdentityAuthority` and `proposeSplitSigner` each name one
replacement that is none of the current or pending keys, the registrar or
the fee recipient; anyone executes it once seven days have passed, and only
the registrar withdraws it. `proposeRegistrar` names a successor registrar
under the same rule; the current registrar may withdraw it, and only the
successor accepts it, once seven days have passed, so the role never moves
to an address that cannot act. Each key has its own pending slot. A pending
identity rotation lifts the owner's cancel cap, so a compromised authority
cannot pin a bad binding while it waits.

```quint
pure def freshKey(p: Prize, successor: str): bool =
  successor != "" and successor != p.identity and successor != p.splitSigner and successor != p.registrar
    and successor != p.feeRecipient and successor != p.pendingIdentity and successor != p.pendingSplitSigner
    and successor != p.pendingRegistrar
pure def canProposeIdentityAuthority(p: Prize, successor: str, by: str): bool =
  p.deployed and by == p.registrar and freshKey(p, successor) and p.pendingIdentity == ""
pure def proposeIdentityAuthority(p: Prize, successor: str, by: str): Prize =
  { ...p, pendingIdentity: successor, identityEffectiveAt: p.now + rotationDelay }
pure def canCancelIdentityRotation(p: Prize, by: str): bool = p.deployed and by == p.registrar and p.pendingIdentity != ""
pure def cancelIdentityRotation(p: Prize, by: str): Prize = { ...p, pendingIdentity: "", identityEffectiveAt: 0 }
pure def canExecuteIdentityRotation(p: Prize): bool = p.pendingIdentity != "" and p.now >= p.identityEffectiveAt
pure def executeIdentityRotation(p: Prize): Prize =
  { ...p, identity: p.pendingIdentity, pendingIdentity: "", identityEffectiveAt: 0 }
pure def canProposeSplitSigner(p: Prize, successor: str, by: str): bool =
  p.deployed and by == p.registrar and freshKey(p, successor) and p.pendingSplitSigner == ""
pure def proposeSplitSigner(p: Prize, successor: str, by: str): Prize =
  { ...p, pendingSplitSigner: successor, splitSignerEffectiveAt: p.now + rotationDelay }
pure def canCancelSplitSignerRotation(p: Prize, by: str): bool =
  p.deployed and by == p.registrar and p.pendingSplitSigner != ""
pure def cancelSplitSignerRotation(p: Prize, by: str): Prize = { ...p, pendingSplitSigner: "", splitSignerEffectiveAt: 0 }
pure def canExecuteSplitSignerRotation(p: Prize): bool =
  p.pendingSplitSigner != "" and p.now >= p.splitSignerEffectiveAt
pure def executeSplitSignerRotation(p: Prize): Prize =
  { ...p, splitSigner: p.pendingSplitSigner, pendingSplitSigner: "", splitSignerEffectiveAt: 0 }
pure def canProposeRegistrar(p: Prize, successor: str, by: str): bool =
  p.deployed and by == p.registrar and freshKey(p, successor) and p.pendingRegistrar == ""
pure def proposeRegistrar(p: Prize, successor: str, by: str): Prize =
  { ...p, pendingRegistrar: successor, registrarEffectiveAt: p.now + rotationDelay }
pure def canCancelRegistrarTransfer(p: Prize, by: str): bool =
  p.deployed and by == p.registrar and p.pendingRegistrar != ""
pure def cancelRegistrarTransfer(p: Prize, by: str): Prize = { ...p, pendingRegistrar: "", registrarEffectiveAt: 0 }
pure def canAcceptRegistrar(p: Prize, by: str): bool =
  p.pendingRegistrar != "" and by == p.pendingRegistrar and p.now >= p.registrarEffectiveAt
pure def acceptRegistrar(p: Prize, by: str): Prize =
  { ...p, registrar: p.pendingRegistrar, pendingRegistrar: "", registrarEffectiveAt: 0 }
pure def alwaysKeysSeparate(p: Prize): bool = p.deployed implies
  (p.registrar != "" and p.identity != "" and p.splitSigner != "" and p.registrar != p.identity
    and p.registrar != p.splitSigner and p.registrar != p.feeRecipient and p.identity != p.splitSigner
    and p.identity != p.feeRecipient and p.splitSigner != p.feeRecipient
    and p.pendingIdentity != p.registrar and p.pendingIdentity != p.feeRecipient and p.pendingIdentity != p.splitSigner
    and p.pendingSplitSigner != p.registrar and p.pendingSplitSigner != p.feeRecipient
    and p.pendingSplitSigner != p.identity
    and (p.pendingIdentity == "" or p.pendingIdentity != p.pendingSplitSigner)
    and p.pendingRegistrar != p.registrar and p.pendingRegistrar != p.identity and p.pendingRegistrar != p.splitSigner
    and p.pendingRegistrar != p.feeRecipient
    and (p.pendingRegistrar == "" or (p.pendingRegistrar != p.pendingIdentity
      and p.pendingRegistrar != p.pendingSplitSigner)))
pure def stepIdentityChangesOnlyAfterNotice(before: Prize, after: Prize): bool =
  after.identity != before.identity implies
    (not(before.deployed) or (before.pendingIdentity == after.identity and before.now >= before.identityEffectiveAt))
pure def stepSplitSignerChangesOnlyAfterNotice(before: Prize, after: Prize): bool =
  after.splitSigner != before.splitSigner implies
    (not(before.deployed)
      or (before.pendingSplitSigner == after.splitSigner and before.now >= before.splitSignerEffectiveAt))
pure def stepRegistrarChangesOnlyAfterNotice(before: Prize, after: Prize): bool =
  after.registrar != before.registrar implies
    (not(before.deployed) or (before.pendingRegistrar == after.registrar and before.now >= before.registrarEffectiveAt))
pure def alwaysRotationNoticed(p: Prize): bool = (p.pendingIdentity != "" implies p.identityEffectiveAt > 0)
  and (p.pendingSplitSigner != "" implies p.splitSignerEffectiveAt > 0)
  and (p.pendingRegistrar != "" implies p.registrarEffectiveAt > 0)
pure def sometimesIdentityRotated(p: Prize): bool = p.deployed and p.identity == "nextAttester"
pure def sometimesSplitSignerRotated(p: Prize): bool = p.deployed and p.splitSigner == "nextAttester"
pure def sometimesRegistrarTransferred(p: Prize): bool = p.deployed and p.registrar == "nextAttester"
```

### The registrar freezes bindings, splits, picks and payments in every vault at once, and lifts the freeze only with no rotation pending

`freeze` stops `bindDestination`, `proposeSplit`, `commitSplitChunk`,
`commitPicks` and `pay`; while frozen the registrar may void a pending split
none of whose chunks is committed, so a split a stolen signer proposed can be
replaced by a new round once the signer is rotated and the factory unfrozen,
and may void an actor's bindings, so a binding a stolen identity key wrote
never pays (rules below); deposits, objections, binding cancellations,
withdrawals, reclaims and fee claims still work. Every vault's payout
deadline and backstop keep running while frozen, so a long freeze lets a
sponsor withdraw a split pot at its backstop and reclaim awards unpaid for a
year. `unfreeze` is refused while either key's rotation is pending, so a
freeze is lifted only once the keys it was set for are settled. A split past
its review and an active binding are usable in the block that unfreezes, so
every bad one is voided in every vault before unfreezing.

```quint
pure def canFreeze(p: Prize, by: str): bool = p.deployed and by == p.registrar and not(p.frozen)
pure def freeze(p: Prize, by: str): Prize = { ...p, frozen: true }
pure def canUnfreeze(p: Prize, by: str): bool =
  p.deployed and by == p.registrar and p.frozen and p.pendingIdentity == "" and p.pendingSplitSigner == ""
pure def unfreeze(p: Prize, by: str): Prize = { ...p, frozen: false }
pure def stepUnfrozenOnlyWithNoRotationPending(before: Prize, after: Prize): bool =
  (before.frozen and not(after.frozen)) implies (before.pendingIdentity == "" and before.pendingSplitSigner == "")
pure def sometimesFrozen(p: Prize): bool = p.frozen and p.created
```

## Story: Create and fund a prize pot

### The caller becomes the owner of a prize over an allowed token whose window ends in the future and whose payout deadline falls 14 to 90 days after it

A window that has already ended could never be funded, so it is refused. A prize ID belongs to the owner who created it: the factory keys vaults by
owner and ID, so another account using the same ID creates its own vault
and never blocks or takes the sponsor's, and the same owner cannot reuse an
ID.

```quint
pure def idTaken(p: Prize, prizeId: int, by: str): bool = p.prizeIds.some(k => k.owner == by and k.id == prizeId)
pure def canCreatePrize(p: Prize, prizeId: int, token: str, windowStart: int, windowEnd: int, payoutDeadline: int,
  rule: AwardRule, stated: int, by: str): bool =
  p.deployed and not(p.created) and by != "" and prizeId > 0 and not(idTaken(p, prizeId, by))
    and p.allowedTokens.contains(token) and windowEnd > windowStart and windowEnd > p.now and stated > 0
    and payoutDeadline >= windowEnd + minPayoutPeriod and payoutDeadline <= windowEnd + maxPayoutPeriod
pure def createPrize(p: Prize, prizeId: int, token: str, windowStart: int, windowEnd: int, payoutDeadline: int,
  rule: AwardRule, stated: int, by: str): Prize =
  { ...p, created: true, owner: by, prizeId: prizeId, prizeIds: p.prizeIds.append({ owner: by, id: prizeId }),
    token: token, windowStart: windowStart, windowEnd: windowEnd, payoutDeadline: payoutDeadline, rule: rule,
    stated: stated }
pure def canCreateOtherPrize(p: Prize, prizeId: int, by: str): bool =
  p.deployed and by != "" and prizeId > 0 and not(idTaken(p, prizeId, by)) and p.allowedTokens.size() > 0
pure def createOtherPrize(p: Prize, prizeId: int, by: str): Prize =
  { ...p, prizeIds: p.prizeIds.append({ owner: by, id: prizeId }) }
pure def alwaysPrizeIdsPerOwner(p: Prize): bool =
  p.prizeIds.every(k => p.prizeIds.select(o => o.owner == k.owner and o.id == k.id).length() == 1 and k.id > 0)
    and (p.created implies idTaken(p, p.prizeId, p.owner))
pure def sometimesSameIdTwoOwners(p: Prize): bool =
  p.created and p.prizeIds.some(k => k.id == p.prizeId and k.owner != p.owner)
pure def alwaysPrizeWellFormed(p: Prize): bool = p.created implies
  (p.deployed and p.owner != "" and p.token != "" and p.windowEnd > p.windowStart and p.stated > 0
    and p.payoutDeadline >= p.windowEnd + minPayoutPeriod and p.payoutDeadline <= p.windowEnd + maxPayoutPeriod)
pure def alwaysUncreatedEmpty(p: Prize): bool = not(p.created) implies
  (p.deposited == 0 and p.balance == 0 and p.awards.length() == 0 and p.split.round == 0 and p.bindings.length() == 0
    and p.prizeId == 0 and p.picksBatches == 0)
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

Every award of a split chunk or a batch of picks needs a positive actor,
gross and source not used before; a list holds at most 50 awards, its total
must fit the free balance, and the whole list commits or nothing does. Each award's fee is the ordinary 2%,
rounded up once.

```quint
pure val noAward: Award = { source: 0, actor: 0, gross: 0, fee: 0, committedAt: 0, paid: false, reclaimed: false }
pure def awardFor(awards: List[Award], source: int): Award =
  awards.foldl(noAward, (found, a) => if (a.source == source) a else found)
pure def withAward(awards: List[Award], updated: Award): List[Award] =
  awards.foldl(List(), (acc, a) => acc.append(if (a.source == updated.source) updated else a))
pure def totalOf(entries: List[Entry]): int = entries.foldl(0, (s, e) => s + e.gross)
pure def recordable(entries: List[Entry], p: Prize): bool =
  entries.length() > 0 and entries.length() <= maxChunkEntries and totalOf(entries) <= p.free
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

### Anyone proposes the split signer's attested split once the window has ended, at least 72 hours before the backstop, and only a split that will commit

`proposeSplit` is for a split pot. It takes the whole split as 1 to 10
chunks of 1 to 50 awards and the split signer's signature over the root
(keccak256 over the ordered chunk roots), the total, the count and the next
round. Every award has a positive actor, gross and source; sources rise
strictly across the whole split, so none repeats, and none was used before;
the total fits the free balance. A proposal that could not commit is
refused up front. A new round is accepted only when none exists or the last
one was objected or voided. No proposal is accepted in the last 72 hours before the
backstop, so every accepted proposal can be committed before it.

```quint
pure def allEntries(chunks: List[List[Entry]]): List[Entry] = chunks.foldl(List(), (acc, c) => acc.concat(c))
pure def risingSources(entries: List[Entry]): bool =
  entries.foldl(0, (previous, e) => if (previous >= 0 and e.source > previous) e.source else -1) >= 0
pure def validSplit(p: Prize, chunks: List[List[Entry]]): bool =
  chunks.length() > 0 and chunks.length() <= maxChunks
    and chunks.every(c => c.length() > 0 and c.length() <= maxChunkEntries)
    and allEntries(chunks).every(e => e.actor > 0 and e.gross > 0 and e.source > 0 and awardFor(p.awards, e.source).actor == 0)
    and risingSources(allEntries(chunks)) and totalOf(allEntries(chunks)) <= p.free
pure def indexed(chunks: List[List[Entry]]): List[Chunk] =
  chunks.foldl(List(), (acc, c) => acc.append({ index: acc.length(), entries: c, committed: false }))
pure def committedChunks(p: Prize): int = p.split.chunks.select(c => c.committed).length()
pure def remaining(p: Prize): List[Entry] =
  p.split.chunks.foldl(List(), (acc, c) => if (c.committed) acc else acc.concat(c.entries))
pure def splitPending(p: Prize): bool =
  p.rule == Split and p.split.round > 0 and not(p.split.objected) and not(p.split.committed) and not(p.split.voided)
pure def canProposeSplit(p: Prize, chunks: List[List[Entry]], attested: bool): bool =
  p.created and p.rule == Split and not(p.frozen) and p.now >= p.windowEnd and p.now < p.windowEnd + backstop - splitReview
    and validSplit(p, chunks)
    and (p.split.round == 0 or ((p.split.objected or p.split.voided) and not(p.split.committed))) and attested
pure def proposeSplit(p: Prize, chunks: List[List[Entry]], attested: bool): Prize =
  { ...p, split: { round: p.split.round + 1, chunks: indexed(chunks), total: totalOf(allEntries(chunks)), proposedAt: p.now,
    objected: false, committed: false, voided: false } }
pure def alwaysSplitWellFormed(p: Prize): bool = p.split.round > 0 implies
  (p.rule == Split and p.split.proposedAt >= p.windowEnd and p.split.proposedAt <= p.now and p.split.total > 0
    and p.split.chunks.length() > 0 and p.split.chunks.length() <= maxChunks
    and (p.split.chunks.some(c => c.committed) implies p.now >= p.split.proposedAt + splitReview)
    and p.split.chunks.every(c => p.split.chunks.select(o => o.index == c.index).length() == 1
      and c.entries.every(e => e.gross > 0))
    and risingSources(remaining(p))
    and not(p.split.objected and p.split.chunks.some(c => c.committed))
    and not(p.split.voided and p.split.chunks.some(c => c.committed)) and not(p.split.voided and p.split.objected)
    and p.split.committed == p.split.chunks.every(c => c.committed))
pure def alwaysProposalCommittableBeforeBackstop(p: Prize): bool =
  p.split.round > 0 implies p.split.proposedAt + splitReview < p.windowEnd + backstop
pure def alwaysPendingSplitFits(p: Prize): bool =
  (splitPending(p) and p.now < p.windowEnd + backstop) implies
    (totalOf(remaining(p)) <= p.free and remaining(p).every(e => awardFor(p.awards, e.source).actor == 0))
pure def sometimesSplitProposed(p: Prize): bool = p.split.round > 0
```

### The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early

An objected round never commits. The pot stays locked until a later round
is committed or the backstop passes.

```quint
pure def canObjectSplit(p: Prize, by: str): bool =
  p.created and by == p.owner and splitPending(p) and p.objections == 0 and p.now < p.split.proposedAt + splitReview
pure def objectSplit(p: Prize, by: str): Prize = { ...p, split: { ...p.split, objected: true }, objections: 1 }
pure def alwaysOneObjection(p: Prize): bool = p.objections >= 0 and p.objections <= 1
  and (p.split.objected implies p.objections == 1)
pure def sometimesObjected(p: Prize): bool = p.objections == 1
```

### While the factory is frozen, the registrar voids a pending split before any chunk of it commits

`voidSplit` is the registrar's, only while the factory is frozen, only for a
proposed split that is neither objected nor committed and has no committed
chunk. A voided round never commits; a new round may be proposed. Voiding
does not use the sponsor's objection and does not open the lock: a split pot
stays locked until a later split is committed or the backstop passes.

```quint
pure def canVoidSplit(p: Prize, by: str): bool =
  p.created and p.frozen and by == p.registrar and splitPending(p) and not(p.split.chunks.some(c => c.committed))
pure def voidSplit(p: Prize, by: str): Prize = { ...p, split: { ...p.split, voided: true } }
pure def stepVoidOnlyByFrozenRegistrar(before: Prize, after: Prize): bool =
  (after.split.voided and not(before.split.voided) and after.split.round == before.split.round) implies
    (before.frozen and committedChunks(before) == 0 and after.objections == before.objections)
pure def sometimesSplitVoided(p: Prize): bool = p.split.voided
pure def sometimesCommittedAfterVoid(p: Prize): bool = p.split.committed and p.split.round > 1 and p.objections == 0
```

### Anyone commits each chunk of the proposed split once, after its 72-hour review has passed without an objection

`commitSplitChunk` takes a chunk's index and its exact awards. The split is
committed once every chunk is.

```quint
pure def chunkAt(p: Prize, index: int): List[Chunk] = p.split.chunks.select(c => c.index == index)
pure def canCommitSplitChunk(p: Prize, index: int, entries: List[Entry]): bool =
  p.created and not(p.frozen) and splitPending(p) and p.now >= p.split.proposedAt + splitReview
    and chunkAt(p, index).some(c => not(c.committed) and c.entries == entries) and recordable(entries, p)
pure def commitSplitChunk(p: Prize, index: int, entries: List[Entry]): Prize =
  val q = recorded(entries, p)
  val chunks = q.split.chunks.foldl(List(), (acc, c) => acc.append(if (c.index == index) { ...c, committed: true } else c))
  { ...q, split: { ...q.split, chunks: chunks, committed: chunks.every(c => c.committed) } }
pure def stepSplitCommitsAfterReview(before: Prize, after: Prize): bool =
  (committedChunks(after) > committedChunks(before) and after.split.round == before.split.round) implies
    (not(before.split.objected) and not(before.frozen) and before.now >= before.split.proposedAt + splitReview)
pure def sometimesSplitCommitted(p: Prize): bool = p.split.committed
pure def sometimesSplitInChunks(p: Prize): bool = p.split.committed and p.split.chunks.length() > 1
```

### The sponsor commits attested picks only between the window end and the payout deadline

`commitPicks` is for a sponsor-picks pot. Each batch of at most 50 awards
carries the split signer's signature over its root, total, count and the
next consecutive batch number. It is refused while the factory is frozen.

```quint
pure def canCommitPicks(p: Prize, entries: List[Entry], batch: int, attested: bool, by: str): bool =
  p.created and by == p.owner and p.rule == SponsorPicks and not(p.frozen) and p.now >= p.windowEnd
    and p.now < p.payoutDeadline
    and batch == p.picksBatches + 1 and attested and recordable(entries, p)
pure def commitPicks(p: Prize, entries: List[Entry], batch: int, attested: bool, by: str): Prize =
  val q = recorded(entries, p)
  { ...q, picksBatches: batch }
pure def stepPicksBeforePayoutDeadline(before: Prize, via: str, after: Prize): bool =
  after.picksBatches > before.picksBatches implies
    (via == "commitPicks" and before.rule == SponsorPicks and before.now >= before.windowEnd
      and before.now < before.payoutDeadline)
pure def stepAwardsOnlyBySplitOrPicks(before: Prize, via: str, after: Prize): bool =
  after.awards.length() > before.awards.length() implies (via == "commitSplitChunk" or via == "commitPicks")
pure def alwaysPicksOnlyOnPicksPots(p: Prize): bool = p.picksBatches > 0 implies p.rule == SponsorPicks
pure def sometimesPicksCommitted(p: Prize): bool = p.picksBatches > 0
```

## Story: Pay awards and release what is left

### The identity authority binds a wallet that co-signed the exact binding, a replacement waits three days, and the sponsor cannot cancel an active binding before the payout deadline

An actor's first binding activates at once. A binding that replaces an
existing one activates three days later, and until then the binding in
force before it stays payable, so a stolen identity key cannot redirect a
committed award at once. The owner cancels a replacement that has not
activated at any time. While a live binding is in force behind it, the
cancel is free and that binding stays payable: the sponsor can keep an
actor on its existing binding as long as it likes, nothing is redirected,
but if that wallet cannot receive (an issuer-frozen address) the award waits
for the 365-day reclaim. When nothing live is behind it (the earlier binding
was cancelled or voided), the cancel counts toward the same cap as an
active cancel, so a sponsor cannot keep an award unpayable by cancelling
every new binding (final review, 6 December 2026). A
cancelled replacement never activates (`never` stands for the contract's
largest timestamp). An active binding is cancelled only by
the owner, only after the payout deadline, only for the latest unpaid
uncancelled version inside its review or commit window, and at most three
times between payments unless an identity rotation is pending. Binding is
refused while the factory is frozen.

```quint
pure val noBinding: Binding = { actor: 0, version: 0, activatesAt: 0, cancelled: false, prior: 0, paidVersion: 0,
  cancels: 0 }
pure def bindingFor(bs: List[Binding], actor: int): Binding =
  bs.foldl(noBinding, (found, b) => if (b.actor == actor) b else found)
pure def withBinding(bs: List[Binding], b: Binding): List[Binding] =
  if (bs.some(x => x.actor == b.actor)) bs.foldl(List(), (acc, x) => acc.append(if (x.actor == b.actor) b else x))
  else bs.append(b)
pure def lastCommittedAt(awards: List[Award], actor: int): int =
  awards.foldl(0, (t, a) => if (a.actor == actor and a.committedAt > t) a.committedAt else t)
pure def payableVersion(p: Prize, b: Binding): int =
  if (p.now < b.activatesAt) b.prior else if (b.cancelled) 0 else b.version
pure def canBindDestination(p: Prize, actor: int, walletSigned: bool, by: str): bool =
  p.created and not(p.frozen) and by == p.identity and actor > 0 and walletSigned
pure def bindDestination(p: Prize, actor: int, walletSigned: bool, by: str): Prize =
  val old = bindingFor(p.bindings, actor)
  val updated = if (old.version == 0) { ...old, actor: actor, version: 1, activatesAt: p.now, cancelled: false, prior: 0 }
    else { ...old, version: old.version + 1, activatesAt: p.now + rebindDelay, cancelled: false,
      prior: if (p.now < old.activatesAt) old.prior else if (old.cancelled) 0 else old.version }
  { ...p, bindings: withBinding(p.bindings, updated) }
pure def pendingReplacement(p: Prize, b: Binding): bool = b.version > 0 and not(b.cancelled) and p.now < b.activatesAt
pure def freeCancel(p: Prize, b: Binding): bool = pendingReplacement(p, b) and b.prior > 0
pure def canCancelBinding(p: Prize, actor: int, by: str): bool =
  val b = bindingFor(p.bindings, actor)
  val committed = lastCommittedAt(p.awards, actor)
  p.created and by == p.owner and b.version > 0 and not(b.cancelled) and b.version != b.paidVersion
    and (freeCancel(p, b) or ((pendingReplacement(p, b) or (p.now >= p.payoutDeadline
      and (p.now < b.activatesAt + p.bindingDelay or (committed != 0 and p.now < committed + p.bindingDelay))))
      and (p.pendingIdentity != "" or b.cancels < maxCancels)))
pure def cancelBinding(p: Prize, actor: int, by: str): Prize =
  val b = bindingFor(p.bindings, actor)
  val cancels = if (freeCancel(p, b) or p.pendingIdentity != "") b.cancels else b.cancels + 1
  { ...p, bindings: withBinding(p.bindings, if (pendingReplacement(p, b))
    { ...b, cancelled: true, activatesAt: never, cancels: cancels } else { ...b, cancelled: true, cancels: cancels }) }
pure def stepNoCancelWhileLocked(before: Prize, via: str, after: Prize): bool =
  via == "cancelBinding" implies
    (before.now >= before.payoutDeadline or after.bindings.some(b => b.activatesAt == never
      and bindingFor(before.bindings, b.actor).activatesAt != never))
pure def stepReplacementWaits(before: Prize, after: Prize): bool = after.bindings.every(b =>
  b.version > bindingFor(before.bindings, b.actor).version implies
    (if (b.version == 1) b.activatesAt == before.now else b.activatesAt == before.now + rebindDelay))
pure def alwaysBindingsWellFormed(p: Prize): bool = p.bindings.every(b =>
  p.bindings.select(o => o.actor == b.actor).length() == 1 and b.actor > 0 and b.version > 0
    and b.paidVersion >= 0 and b.paidVersion <= b.version and b.cancels >= 0 and b.cancels <= maxCancels
    and b.prior >= 0 and b.prior < b.version and (b.version == 1 implies b.prior == 0)
    and b.activatesAt > 0 and (b.activatesAt <= p.now + rebindDelay or (b.cancelled and b.activatesAt == never)))
pure def stepUncoveredCancelCounts(before: Prize, via: str, after: Prize): bool =
  via == "cancelBinding" implies after.bindings.every(b =>
    (b.cancelled and not(bindingFor(before.bindings, b.actor).cancelled) and before.pendingIdentity == ""
      and not(freeCancel(before, bindingFor(before.bindings, b.actor))))
      implies b.cancels == bindingFor(before.bindings, b.actor).cancels + 1)
pure def sometimesPendingCancelled(p: Prize): bool = p.bindings.some(b => b.activatesAt == never and b.prior > 0)
pure def sometimesUncoveredPendingCancelCounted(p: Prize): bool =
  p.bindings.some(b => b.activatesAt == never and b.prior == 0 and b.cancels > 1)
```

### While the factory is frozen, the registrar voids an actor's bindings so none of them pays

`voidBinding` is the registrar's, only while the factory is frozen, for an
actor with a binding that could still pay: the latest binding, active or
waiting, is cancelled and the binding in force before it is cleared, so
nothing is payable to the actor. The actor's awards stay committed and
unpaid. Once unfrozen the identity authority binds the actor again; that
binding is a replacement and waits three days, and the sponsor's cancel of it
counts toward the cap. This undoes a binding a stolen identity key planted
before the freeze, or a replacement it queued that would otherwise activate
during the freeze (final review, 6 December 2026).

```quint
pure def canVoidBinding(p: Prize, actor: int, by: str): bool =
  val b = bindingFor(p.bindings, actor)
  p.created and p.frozen and by == p.registrar and b.version > 0 and not(b.cancelled and b.prior == 0)
pure def voidBinding(p: Prize, actor: int, by: str): Prize =
  val b = bindingFor(p.bindings, actor)
  { ...p, bindings: withBinding(p.bindings, { ...b, cancelled: true, activatesAt: p.now, prior: 0 }) }
pure def stepVoidedBindingPaysNothing(before: Prize, via: str, after: Prize): bool =
  via == "voidBinding" implies (before.frozen and after.awards == before.awards
    and after.bindings.every(b => b == bindingFor(before.bindings, b.actor) or payableVersion(after, b) == 0))
pure def sometimesBindingVoided(p: Prize): bool =
  p.frozen and p.bindings.some(b => b.cancelled and b.version > 1 and b.prior == 0 and b.activatesAt <= p.now
    and b.cancels == 0)
```

### Anyone pays a matured award to its actor's payable binding

The caller chooses neither the amount nor the destination. The payable
binding is the latest one once active and uncancelled, or while a
replacement waits, the binding in force before it. The net goes to that
binding and the fee accrues. Payment is refused while the factory is frozen.

```quint
pure def canPay(p: Prize, source: int): bool =
  val a = awardFor(p.awards, source)
  val b = bindingFor(p.bindings, a.actor)
  p.created and not(p.frozen) and a.actor != 0 and not(a.paid) and not(a.reclaimed)
    and p.now >= a.committedAt + p.bindingDelay and payableVersion(p, b) > 0
pure def pay(p: Prize, source: int): Prize =
  val a = awardFor(p.awards, source)
  val b = bindingFor(p.bindings, a.actor)
  val net = a.gross - a.fee
  { ...p, awards: withAward(p.awards, { ...a, paid: true }),
    bindings: withBinding(p.bindings, { ...b, paidVersion: payableVersion(p, b), cancels: 0 }),
    reservedPrincipal: p.reservedPrincipal - net, reservedFees: p.reservedFees - a.fee, paid: p.paid + net,
    payoutFees: p.payoutFees + a.fee, accruedFees: p.accruedFees + a.fee, balance: p.balance - net }
pure def stepPaidToPayableBinding(before: Prize, after: Prize): bool = after.bindings.every(b =>
  b.paidVersion == bindingFor(before.bindings, b.actor).paidVersion
    or b.paidVersion == payableVersion(before, bindingFor(before.bindings, b.actor)))
pure def stepFrozenStopsAwardsBindingsAndPayments(before: Prize, after: Prize): bool =
  before.frozen implies (after.awards.length() == before.awards.length() and after.paid == before.paid
    and after.split.round == before.split.round and committedChunks(after) == committedChunks(before)
    and after.picksBatches == before.picksBatches
    and after.bindings.every(b => bindingFor(before.bindings, b.actor).version == b.version))
pure def sometimesPaid(p: Prize): bool = p.paid > 0
pure def sometimesPaidPriorDuringReplacement(p: Prize): bool =
  p.bindings.some(b => p.now < b.activatesAt and b.prior > 0 and b.paidVersion == b.prior)
```

### The sponsor withdraws nothing while the pot is locked

Free funds return to the owner, less the 2% fee, only from the window end
plus 90 days, or before that from the payout deadline: for a sponsor-picks
pot always, and for a split pot only once its split is committed. Neither
an objection nor a missing proposal releases a split pot early. Reserved and
accrued funds never return this way.

```quint
pure def withdrawable(p: Prize): bool =
  p.now >= p.windowEnd + backstop or (p.now >= p.payoutDeadline and (p.rule == SponsorPicks or p.split.committed))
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
pure def lawSplitPotHeldUntilCommitOrBackstop(p: Prize): bool =
  (p.rule == Split and not(p.split.committed) and p.now < p.windowEnd + backstop) implies not(withdrawable(p))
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

### Simulation samples cover both chains, both rules, the lock, the review, the backstop, the freeze and replacements

These sets bound simulation only. The window ends at 1,000; the samples reach
the review end, a replacement's activation, both payout deadlines, the last
proposal time, the backstop and a year after it.

```quint
pure val chainValues = Set(8453, 4663, 1)
pure val registrarValues = Set("registrar", "attester")
pure val identityValues = Set("attester", "registrar")
pure val signerValues = Set("signer", "attester")
pure val feeRecipientValues = Set("fees", "oldFees", "attester")
pure val delayValues = Set(0, 86400, 1209601)
pure val successorValues = Set("nextAttester", "registrar", "fees", "signer")
pure val byValues = Set("sponsor", "registrar", "attester", "signer", "nextAttester", "other")
pure val prizeIdValues = Set(0, 1, 2)
pure val tokenValues = Set("usdc", "usdg", "other", "")
pure val windowStartValues = Set(1, 2000)
pure val windowEndValues = Set(1000)
pure val payoutDeadlineValues = Set(1210600, 7777000, 8641000)
pure val ruleValues = Set(Split, SponsorPicks)
pure val statedValues = Set(0, 100)
pure val amountValues = Set(54, 100)
pure val transferExactValues = Set(true, false)
pure val chunksValues = Set(List(),
  List(List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 })),
  List(List({ actor: 1, gross: 50, source: 12 })),
  List(List({ actor: 1, gross: 50, source: 10 }), List({ actor: 2, gross: 4, source: 11 })),
  List(List({ actor: 1, gross: 50, source: 11 }), List({ actor: 2, gross: 4, source: 10 })),
  List(List({ actor: 1, gross: 50, source: 13 }, { actor: 1, gross: 50, source: 13 })))
pure val indexValues = Set(0, 1)
pure val entriesValues = Set(List(),
  List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
  List({ actor: 1, gross: 50, source: 10 }),
  List({ actor: 2, gross: 4, source: 11 }),
  List({ actor: 1, gross: 50, source: 12 }),
  List({ actor: 1, gross: 50, source: 13 }, { actor: 1, gross: 50, source: 13 }))
pure val batchValues = Set(1, 2)
pure val attestedValues = Set(true, false)
pure val actorValues = Set(1, 2)
pure val walletSignedValues = Set(true, false)
pure val sourceValues = Set(10, 11, 12)
pure val grossValues = Set(0, 46, 50, 100)
pure val timestampValues = Set(500, 1000, 260200, 260201, 1210600, 7517800, 7777000, 39400000)
pure val weight_deposit = 4
pure val weight_proposeSplit = 4
pure val weight_commitSplitChunk = 5
pure val weight_commitPicks = 4
pure val weight_bindDestination = 4
pure val weight_pay = 5
pure val weight_tick = 3
pure val eval_witness_sometimesSplitCommitted = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 })), true, "other"),
  ("tick", 260200, "other"),
  ("commitSplitChunk", 0, List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "other"))
pure val eval_witness_sometimesSplitInChunks = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 10 }), List({ actor: 2, gross: 4, source: 11 })), true,
    "other"),
  ("tick", 260200, "other"),
  ("commitSplitChunk", 1, List({ actor: 2, gross: 4, source: 11 }), "other"),
  ("commitSplitChunk", 0, List({ actor: 1, gross: 50, source: 10 }), "other"))
pure val eval_witness_sometimesPaid = (
  ("deployFactory", 4663, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdg", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 12 })), true, "other"),
  ("tick", 260200, "other"),
  ("commitSplitChunk", 0, List({ actor: 1, gross: 50, source: 12 }), "other"),
  ("bindDestination", 1, true, "attester"),
  ("pay", 12, "other"))
pure val eval_witness_sometimesPaidPriorDuringReplacement = (
  ("deployFactory", 4663, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdg", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("bindDestination", 1, true, "attester"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 12 })), true, "other"),
  ("tick", 260200, "other"),
  ("commitSplitChunk", 0, List({ actor: 1, gross: 50, source: 12 }), "other"),
  ("bindDestination", 1, true, "attester"),
  ("pay", 12, "other"))
pure val eval_witness_sometimesPendingCancelled = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("bindDestination", 1, true, "attester"),
  ("bindDestination", 1, true, "attester"),
  ("cancelBinding", 1, "sponsor"))
pure val eval_witness_sometimesObjected = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 12 })), true, "other"),
  ("objectSplit", "sponsor"))
pure val eval_witness_sometimesWithdrawnAtBackstop = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 12 })), true, "other"),
  ("tick", 7777000, "other"),
  ("withdrawUnused", 46, "sponsor"))
pure val eval_witness_sometimesPicksCommitted = (
  ("deployFactory", 4663, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdg", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("commitPicks", List({ actor: 1, gross: 50, source: 12 }), 1, true, "sponsor"))
pure val eval_witness_sometimesReclaimed = (
  ("deployFactory", 4663, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdg", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("commitPicks", List({ actor: 1, gross: 50, source: 12 }), 1, true, "sponsor"),
  ("tick", 39400000, "other"),
  ("reclaimAward", 12, "sponsor"))
pure val eval_witness_sometimesTokenDisallowed = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("setAllowedToken", "usdc", false, "registrar"))
pure val eval_witness_sometimesIdentityRotated = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("proposeIdentityAuthority", "nextAttester", "registrar"),
  ("tick", 1210600, "other"),
  ("executeIdentityRotation", "other"))
pure val eval_witness_sometimesSplitSignerRotated = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("proposeSplitSigner", "nextAttester", "registrar"),
  ("tick", 1210600, "other"),
  ("executeSplitSignerRotation", "other"))
pure val eval_witness_sometimesRegistrarTransferred = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("proposeRegistrar", "nextAttester", "registrar"),
  ("tick", 1210600, "other"),
  ("acceptRegistrar", "nextAttester"))
pure val eval_witness_sometimesBindingVoided = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("bindDestination", 1, true, "attester"),
  ("bindDestination", 1, true, "attester"),
  ("freeze", "registrar"),
  ("voidBinding", 1, "registrar"))
pure val eval_witness_sometimesUncoveredPendingCancelCounted = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 86400, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("tick", 1210600, "other"),
  ("bindDestination", 1, true, "attester"),
  ("cancelBinding", 1, "sponsor"),
  ("bindDestination", 1, true, "attester"),
  ("cancelBinding", 1, "sponsor"))
pure val eval_witness_sometimesFrozen = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("freeze", "registrar"))
pure val eval_witness_sometimesSplitVoided = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 12 })), true, "other"),
  ("freeze", "registrar"),
  ("voidSplit", "registrar"))
pure val eval_witness_sometimesCommittedAfterVoid = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1000, "other"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 12 })), true, "other"),
  ("freeze", "registrar"),
  ("voidSplit", "registrar"),
  ("unfreeze", "registrar"),
  ("proposeSplit", List(List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 })), true, "other"),
  ("tick", 260200, "other"),
  ("commitSplitChunk", 0, List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "other"))
pure val eval_witness_sometimesSameIdTwoOwners = (
  ("deployFactory", 8453, "registrar", "attester", "signer", "fees", 0, "other"),
  ("createOtherPrize", 1, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"))
```
