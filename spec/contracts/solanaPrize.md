# Solana prize program

This specification owns the on-chain state of the `slop-prize` Anchor
program in `packages/contracts/solana/programs/slop-prize/src/lib.rs`: the
Solana counterpart of the [EVM prize vaults](./evmPrize.md), a sponsor-funded
prize over chosen repositories and a fixed window, locked until the window
closes and the awards are committed (operator decision, 10 December 2026). It
is a separate program from the [Solana project escrow](./solanaEscrow.md) and
shares no state, key or upgrade authority with it. One program holds every
prize as program-owned accounts, so removing its upgrade authority makes every
prize's rules final at once.

The product rules are the EVM prize's: the same lock, 72-hour review with one
objection, attested sponsor picks, 2% fee, 90-day backstop, 365-day reclaim and
registrar freeze. Two mechanics differ, because a Solana transaction holds
about 1,232 bytes and cannot carry a whole list (operator decision,
10 December 2026):

- **An award list is staged on chain in pieces, and awards are committed one
  at a time.** Whoever submits a list writes it into a staging account of its
  own; the program checks every entry as it arrives and computes the list's
  Merkle root, total and count itself. A split or a picks batch then reserves
  its whole total at once, and anyone commits each award separately with a
  proof. An award's reclaim clock runs from its list's commit time, never from
  the time the award itself was committed.
- **The part of a committed list whose awards were never committed returns to
  the sponsor's free funds 365 days after the list's commit**, by the sponsor's
  call, so no money is held for good in a program nobody can change.

The rest follows from those two and from Solana's account model:

- A prize keeps a sixth bucket, reserved lists: what a committed split or
  picks batch has reserved but whose awards are not committed yet. The EVM
  vault needs none, because its chunks and batches commit their awards in
  the call that reserves them.
- `withdraw_unused` takes the prize's Split account as an optional account
  (absent or not yet created reads as no committed split), and
  `cancel_binding` takes an optional award of the same prize and actor whose
  commit window allows the cancel, where the EVM vault reads the actor's last
  commit time from storage. A cancel in a commit window is therefore at most
  as permissive as on EVM, and with the mainnet binding delay of zero it never
  applies.
- The split signer's attestation is one Ed25519 signature, checked in the
  instruction just before the attested one, over a message that names the
  program, the prize and the network domain; the EVM vault checks an EIP-712
  signature passed as an argument. The destination wallet signs the binding
  transaction itself instead of a typed message.
- A payment goes to the associated token account of the binding's wallet,
  created at the caller's cost when missing.
- Three rules are stricter than on EVM, chosen after the AI-assisted review
  of December 2026 because the program becomes immutable (operator decision,
  10 December 2026): an allowed mint must have 6 decimals; the owner's cancel
  of a pending replacement binding counts toward the three-cancel cap even
  while the binding before it is live, where the EVM vault never counts it;
  and `reclaim_award`, `release_uncommitted_split` and
  `release_uncommitted_picks` are refused while frozen until 730 days after
  the commit time each measures from, where the EVM vault allows a reclaim
  whenever its 365 days have passed.
- Refusals are the program's `PrizeError` codes, named as on EVM where the
  meaning is the same, with these departures: the EVM `VoidedSplit` is
  `SplitVoided`; `DuplicateAward` and `DuplicatePrize` do not exist, because a
  second award at a source or a second prize at an ID fails when the program
  creates the account at that address; `InvalidWalletSignature` and
  `ReentrantCall` do not exist, because the wallet is a transaction signer and
  an admitted mint has no transfer hook to call back; and `InvalidKey`, `InvalidDelay`,
  `NotUpgradeAuthority`, `NotFrozen`, `WrongMint`, `UnsupportedTokenExtension`,
  `MintNotAllowed`, `Arithmetic`, `SourceNotIncreasing`, `TooManyEntries`,
  `InvalidProof`, `SendMismatch`, `SplitNotCommitted`, `SplitReleased`,
  `PicksReleased`, `WrongDestination` and `WrongDecimals` are Solana's own.

One state holds the program's Config and the first prize it serves; other
prizes appear only as the owner-scoped prize IDs they take. Keys are strings
and the empty string is the default key. The split signer's Ed25519
attestation in the instruction before an attested one, and the destination
wallet's signature on its binding, are booleans the chain adapter verifies;
a Merkle proof is modeled by the award being an entry of its list. A failed or
inexact token transfer fails the whole transaction. Off-chain scoring, consent
and the attester stay in [settlement](../settlement/), and the deployment steps
in `docs/solana-prize-deploy-runbook.md`.

#### Accepted risks

Recorded after the AI-assisted review of December 2026 and left in the
program on purpose (operator decision, 10 December 2026); each matches the EVM
prize:

- A split proposed late can end with nothing awarded: the owner's one
  objection near the end of the proposal window leaves no time for a second
  round, and once the backstop passes the owner can withdraw before anyone
  calls `commit_split`, after which the proposal can never commit. The
  mitigation is operational: propose as soon as the window ends, commit as
  soon as the review ends, and alert on a split that is proposed but not
  committed.
- While an identity authority rotation is pending, the owner's binding
  cancels are not counted; the registrar keeps rotations short.
- Tokens sent straight to a prize's vault instead of through `deposit` are
  never credited and no instruction moves them.
- An award's clock is its list's commit time, so an award committed late is
  payable at once and ages toward the 365-day reclaim from the list's commit.
- Rotating a Config key onto an existing prize's owner is not refused; the
  registrar does not rotate onto a sponsor's wallet.
- Once three of the owner's cancels are counted between payments, the owner
  cannot cancel a hostile pending rebind written by a compromised identity
  authority; it becomes payable after 3 days unless the registrar proposes an
  identity authority rotation (cancels then stop counting) or freezes the
  program and voids the binding.
- A registrar that freezes the program and can never unfreeze it, for
  example after losing a key, stops payments for good. It does not hold the
  money for good: from 730 days after a list's commit the owner can reclaim
  that list's unpaid awards and release its uncommitted remainder even while
  frozen, then withdraw. The cost is that the contributors behind those
  awards are never paid by the program, and that for those 730 days nobody
  can move the money.

## Story: Pin the program's keys

### The program's upgrade authority writes the Config once, with four distinct keys, a non-zero network and a binding delay of at most 14 days

`initialize_config` is signed only by the program's upgrade authority. The
registrar, identity authority, split signer and fee recipient are nonzero
and pairwise distinct, the network domain is nonzero and the binding delay is
from zero through 14 days; the fee recipient, network and binding delay never
change, and the Config is never closed. The upgrade authority is then removed,
after which nobody can change the program. The program itself does not know
the Solana escrow's keys: the deployment planner refuses them in every role
and refuses a deployed rehearsal build, the only build in which the split
review and the minimum payout period are 60 seconds (operator decision,
10 December 2026). The model's clock stays more than the three-day
rebind delay below `never`, the time a cancelled replacement is set to
activate, as in the EVM prize model.

```quint
import money as M from "../settlement/money"
type AwardRule = Split | SponsorPicks
type Entry = { actor: int, gross: int, source: int }
type Staged = { stager: str, entries: List[Entry] }
type SplitRound = { round: int, entries: List[Entry], total: int, proposedAt: int, committedAt: int, awarded: int,
  objected: bool, voided: bool, committed: bool, released: bool }
type Batch = { batch: int, entries: List[Entry], total: int, committedAt: int, awarded: int, released: bool }
type Award = { source: int, actor: int, gross: int, fee: int, listNo: int, committedAt: int, paid: bool,
  reclaimed: bool }
type Binding = { actor: int, version: int, activatesAt: int, cancelled: bool, prior: int, paidVersion: int,
  cancels: int }
type PrizeKey = { owner: str, id: int }
type Prize = { now: int, upgradeAuthority: str, configured: bool, registrar: str, pendingRegistrar: str,
  registrarEffectiveAt: int, identity: str, pendingIdentity: str, identityEffectiveAt: int,
  splitSigner: str, pendingSplitSigner: str, splitSignerEffectiveAt: int, frozen: bool,
  feeRecipient: str, network: int, bindingDelay: int, allowedMints: Set[str], prizeIds: List[PrizeKey], prizeId: int,
  created: bool, owner: str, mint: str, windowStart: int, windowEnd: int, payoutDeadline: int, rule: AwardRule,
  stated: int, free: int, reservedLists: int, deposited: int, reservedPrincipal: int, reservedFees: int, paid: int,
  payoutFees: int, grossWithdrawn: int, withdrawalFees: int, accruedFees: int, claimedFees: int, ownerRefunded: int,
  balance: int, unsolicited: int, staging: List[Staged], split: SplitRound, batches: List[Batch],
  lastPickSource: int, awards: List[Award], bindings: List[Binding], objections: int }
pure val day = 86400
pure val maxBindingDelay = 14 * day
pure val minPayoutPeriod = 14 * day
pure val maxPayoutPeriod = 90 * day
pure val splitReview = 72 * 3600
pure val backstop = 90 * day
pure val unclaimedAfter = 365 * day
pure val frozenLongStop = 2 * unclaimedAfter
pure val rotationDelay = 7 * day
pure val rebindDelay = 3 * day
pure val maxListEntries = 500
pure val maxPicksEntries = 50
pure val maxCancels = 3
pure val never = 9007199254740991
pure val noSplit: SplitRound = { round: 0, entries: List(), total: 0, proposedAt: 0, committedAt: 0, awarded: 0,
  objected: false, voided: false, committed: false, released: false }
pure val initial: Prize = { now: 1, upgradeAuthority: "deployer", configured: false, registrar: "",
  pendingRegistrar: "", registrarEffectiveAt: 0, identity: "", pendingIdentity: "", identityEffectiveAt: 0,
  splitSigner: "", pendingSplitSigner: "", splitSignerEffectiveAt: 0, frozen: false,
  feeRecipient: "", network: 0, bindingDelay: 0, allowedMints: Set(), prizeIds: List(), prizeId: 0,
  created: false, owner: "", mint: "", windowStart: 0, windowEnd: 0, payoutDeadline: 0, rule: Split,
  stated: 0, free: 0, reservedLists: 0, deposited: 0, reservedPrincipal: 0, reservedFees: 0, paid: 0,
  payoutFees: 0, grossWithdrawn: 0, withdrawalFees: 0, accruedFees: 0, claimedFees: 0, ownerRefunded: 0,
  balance: 0, unsolicited: 0, staging: List(), split: noSplit, batches: List(), lastPickSource: 0,
  awards: List(), bindings: List(), objections: 0 }
pure def canInitializeConfig(p: Prize, registrar: str, identity: str, signer: str, feeRecipient: str, network: int,
  delay: int, by: str): bool =
  not(p.configured) and p.upgradeAuthority != "" and by == p.upgradeAuthority and registrar != "" and identity != ""
    and signer != "" and feeRecipient != "" and registrar != identity and registrar != signer
    and registrar != feeRecipient and identity != signer and identity != feeRecipient and signer != feeRecipient
    and network != 0 and delay >= 0 and delay <= maxBindingDelay
pure def initializeConfig(p: Prize, registrar: str, identity: str, signer: str, feeRecipient: str, network: int,
  delay: int, by: str): Prize =
  { ...p, configured: true, registrar: registrar, identity: identity, splitSigner: signer,
    feeRecipient: feeRecipient, network: network, bindingDelay: delay }
pure def canRemoveUpgradeAuthority(p: Prize, by: str): bool = p.upgradeAuthority != "" and by == p.upgradeAuthority
pure def removeUpgradeAuthority(p: Prize, by: str): Prize = { ...p, upgradeAuthority: "" }
pure def canTick(p: Prize, timestamp: int): bool = timestamp > p.now and timestamp < never - rebindDelay
pure def tick(p: Prize, timestamp: int): Prize = { ...p, now: timestamp }
pure def alwaysConfigWellFormed(p: Prize): bool = if (p.configured)
  p.feeRecipient != "" and p.network != 0 and p.bindingDelay >= 0 and p.bindingDelay <= maxBindingDelay
    and not(p.allowedMints.contains(""))
  else (p.registrar == "" and p.identity == "" and p.splitSigner == "" and p.feeRecipient == ""
    and p.pendingRegistrar == "" and p.pendingIdentity == "" and p.pendingSplitSigner == "" and not(p.frozen)
    and not(p.created) and p.prizeIds.length() == 0 and p.allowedMints.size() == 0)
pure def stepConfigOnlyByUpgradeAuthority(before: Prize, after: Prize): bool =
  (after.configured and not(before.configured)) implies before.upgradeAuthority != ""
pure def stepUpgradeAuthorityNeverReturns(before: Prize, after: Prize): bool =
  before.upgradeAuthority == "" implies after.upgradeAuthority == ""
pure def alwaysClockStarted(p: Prize): bool = p.now > 0 and p.now < never - rebindDelay
pure def lawDefaultBuildPeriods(n: int): bool = splitReview == 259200 and minPayoutPeriod == 1209600
pure def sometimesImmutable(p: Prize): bool = p.configured and p.upgradeAuthority == ""
```

### The registrar allows or disallows a mint for new prizes, and a mint it allows passes the token policy and has 6 decimals

`set_allowed_mint` is the registrar's; the registrar may also pay the
account's rent, as a Squads vault does. A mint being allowed must pass the
same admission policy as the escrow (a classic SPL mint, or a Token-2022 mint
with no authorities and only metadata extensions) and have 6 decimals, the
minor unit the site and settlement read amounts in; disallowing skips both
checks. `admitted` is the chain adapter's reading of both. An existing prize
keeps its mint.

```quint
pure def canSetAllowedMint(p: Prize, mint: str, allowed: bool, admitted: bool, by: str): bool =
  p.configured and by == p.registrar and mint != "" and (admitted or not(allowed))
pure def setAllowedMint(p: Prize, mint: str, allowed: bool, admitted: bool, by: str): Prize =
  { ...p, allowedMints: if (allowed) p.allowedMints.union(Set(mint)) else p.allowedMints.exclude(Set(mint)) }
pure def sometimesMintDisallowed(p: Prize): bool = p.created and not(p.allowedMints.contains(p.mint))
```

### No instruction changes the fee recipient, network or binding delay, or a prize's owner, mint, window or rule

```quint
pure def stepTermsFixed(before: Prize, after: Prize): bool =
  (before.configured implies (after.feeRecipient == before.feeRecipient and after.network == before.network
    and after.bindingDelay == before.bindingDelay))
  and (before.created implies (after.owner == before.owner and after.mint == before.mint
    and after.windowStart == before.windowStart and after.windowEnd == before.windowEnd
    and after.payoutDeadline == before.payoutDeadline and after.rule == before.rule and after.stated == before.stated
    and after.prizeId == before.prizeId))
```

### The registrar replaces the identity authority, the split signer or itself only after seven days, and the four keys stay distinct

Each replacement is none of the current or pending keys. Anyone executes an
identity authority or split signer rotation once seven days have passed, and
only the registrar withdraws one. A registrar successor accepts by signing,
once seven days have passed. A pending identity rotation lifts the owner's
cancel cap.

```quint
pure def freshKey(p: Prize, successor: str): bool =
  successor != "" and successor != p.identity and successor != p.splitSigner and successor != p.registrar
    and successor != p.feeRecipient and successor != p.pendingIdentity and successor != p.pendingSplitSigner
    and successor != p.pendingRegistrar
pure def canProposeIdentityAuthority(p: Prize, successor: str, by: str): bool =
  p.configured and by == p.registrar and freshKey(p, successor) and p.pendingIdentity == ""
pure def proposeIdentityAuthority(p: Prize, successor: str, by: str): Prize =
  { ...p, pendingIdentity: successor, identityEffectiveAt: p.now + rotationDelay }
pure def canCancelIdentityRotation(p: Prize, by: str): bool =
  p.configured and by == p.registrar and p.pendingIdentity != ""
pure def cancelIdentityRotation(p: Prize, by: str): Prize = { ...p, pendingIdentity: "", identityEffectiveAt: 0 }
pure def canExecuteIdentityRotation(p: Prize): bool = p.pendingIdentity != "" and p.now >= p.identityEffectiveAt
pure def executeIdentityRotation(p: Prize): Prize =
  { ...p, identity: p.pendingIdentity, pendingIdentity: "", identityEffectiveAt: 0 }
pure def canProposeSplitSigner(p: Prize, successor: str, by: str): bool =
  p.configured and by == p.registrar and freshKey(p, successor) and p.pendingSplitSigner == ""
pure def proposeSplitSigner(p: Prize, successor: str, by: str): Prize =
  { ...p, pendingSplitSigner: successor, splitSignerEffectiveAt: p.now + rotationDelay }
pure def canCancelSplitSignerRotation(p: Prize, by: str): bool =
  p.configured and by == p.registrar and p.pendingSplitSigner != ""
pure def cancelSplitSignerRotation(p: Prize, by: str): Prize =
  { ...p, pendingSplitSigner: "", splitSignerEffectiveAt: 0 }
pure def canExecuteSplitSignerRotation(p: Prize): bool =
  p.pendingSplitSigner != "" and p.now >= p.splitSignerEffectiveAt
pure def executeSplitSignerRotation(p: Prize): Prize =
  { ...p, splitSigner: p.pendingSplitSigner, pendingSplitSigner: "", splitSignerEffectiveAt: 0 }
pure def canProposeRegistrar(p: Prize, successor: str, by: str): bool =
  p.configured and by == p.registrar and freshKey(p, successor) and p.pendingRegistrar == ""
pure def proposeRegistrar(p: Prize, successor: str, by: str): Prize =
  { ...p, pendingRegistrar: successor, registrarEffectiveAt: p.now + rotationDelay }
pure def canCancelRegistrarTransfer(p: Prize, by: str): bool =
  p.configured and by == p.registrar and p.pendingRegistrar != ""
pure def cancelRegistrarTransfer(p: Prize, by: str): Prize = { ...p, pendingRegistrar: "", registrarEffectiveAt: 0 }
pure def canAcceptRegistrar(p: Prize, by: str): bool =
  p.pendingRegistrar != "" and by == p.pendingRegistrar and p.now >= p.registrarEffectiveAt
pure def acceptRegistrar(p: Prize, by: str): Prize =
  { ...p, registrar: p.pendingRegistrar, pendingRegistrar: "", registrarEffectiveAt: 0 }
pure def alwaysKeysSeparate(p: Prize): bool = p.configured implies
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
    (not(before.configured) or (before.pendingIdentity == after.identity and before.now >= before.identityEffectiveAt))
pure def stepSplitSignerChangesOnlyAfterNotice(before: Prize, after: Prize): bool =
  after.splitSigner != before.splitSigner implies
    (not(before.configured)
      or (before.pendingSplitSigner == after.splitSigner and before.now >= before.splitSignerEffectiveAt))
pure def stepRegistrarChangesOnlyAfterNotice(before: Prize, after: Prize): bool =
  after.registrar != before.registrar implies
    (not(before.configured)
      or (before.pendingRegistrar == after.registrar and before.now >= before.registrarEffectiveAt))
pure def alwaysRotationNoticed(p: Prize): bool = (p.pendingIdentity != "" implies p.identityEffectiveAt > 0)
  and (p.pendingSplitSigner != "" implies p.splitSignerEffectiveAt > 0)
  and (p.pendingRegistrar != "" implies p.registrarEffectiveAt > 0)
pure def sometimesIdentityRotated(p: Prize): bool = p.configured and p.identity == "nextAttester"
pure def sometimesSplitSignerRotated(p: Prize): bool = p.configured and p.splitSigner == "nextAttester"
pure def sometimesRegistrarTransferred(p: Prize): bool = p.configured and p.registrar == "nextAttester"
```

### The registrar freezes bindings, split proposals and commits, picks, award commits, payments, award reclaims and releases, and lifts the freeze only with no rotation pending

`freeze` stops `bind_wallet`, `propose_split`, `commit_split`,
`commit_split_award`, `commit_picks`, `commit_pick_award`, `pay`,
`reclaim_award`, `release_uncommitted_split` and
`release_uncommitted_picks`; while frozen the registrar may void a pending
split or an actor's bindings. Deposits, staging, objections, binding
cancellations, withdrawals and fee claims still work, and every deadline
keeps running. Stopping reclaims and releases means a freeze cannot hand the
sponsor every unpaid award or uncommitted remainder. The stop is not for
good: from 730 days after the commit time each measures from, a reclaim or a
release is allowed even while frozen, so a registrar that can never unfreeze
cannot hold a sponsor's money for good (operator decision,
10 December 2026).
`unfreeze` is refused while an identity authority or split signer rotation
is pending.

```quint
pure def canFreeze(p: Prize, by: str): bool = p.configured and by == p.registrar and not(p.frozen)
pure def freeze(p: Prize, by: str): Prize = { ...p, frozen: true }
pure def canUnfreeze(p: Prize, by: str): bool =
  p.configured and by == p.registrar and p.frozen and p.pendingIdentity == "" and p.pendingSplitSigner == ""
pure def unfreeze(p: Prize, by: str): Prize = { ...p, frozen: false }
pure def stepUnfrozenOnlyWithNoRotationPending(before: Prize, after: Prize): bool =
  (before.frozen and not(after.frozen)) implies (before.pendingIdentity == "" and before.pendingSplitSigner == "")
pure def sometimesFrozen(p: Prize): bool = p.frozen and p.created
```

## Story: Create and fund a prize

### The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it

The prize's address comes from its owner and a nonzero 32-byte prize ID, so
IDs are per owner: another account using the same ID creates its own prize.
The mint must be allowed at that moment, the stated amount positive, and the
owner none of the four Config keys.

```quint
pure def idTaken(p: Prize, prizeId: int, by: str): bool = p.prizeIds.some(k => k.owner == by and k.id == prizeId)
pure def configKey(p: Prize, by: str): bool =
  by == p.registrar or by == p.identity or by == p.splitSigner or by == p.feeRecipient
pure def canCreatePrize(p: Prize, prizeId: int, mint: str, windowStart: int, windowEnd: int, payoutDeadline: int,
  rule: AwardRule, stated: int, by: str): bool =
  p.configured and not(p.created) and by != "" and not(configKey(p, by)) and prizeId > 0
    and not(idTaken(p, prizeId, by)) and p.allowedMints.contains(mint) and windowEnd > windowStart
    and windowEnd > p.now and stated > 0 and payoutDeadline >= windowEnd + minPayoutPeriod
    and payoutDeadline <= windowEnd + maxPayoutPeriod
pure def createPrize(p: Prize, prizeId: int, mint: str, windowStart: int, windowEnd: int, payoutDeadline: int,
  rule: AwardRule, stated: int, by: str): Prize =
  { ...p, created: true, owner: by, prizeId: prizeId, prizeIds: p.prizeIds.append({ owner: by, id: prizeId }),
    mint: mint, windowStart: windowStart, windowEnd: windowEnd, payoutDeadline: payoutDeadline, rule: rule,
    stated: stated }
pure def canCreateOtherPrize(p: Prize, prizeId: int, by: str): bool =
  p.configured and by != "" and not(configKey(p, by)) and prizeId > 0 and not(idTaken(p, prizeId, by))
pure def createOtherPrize(p: Prize, prizeId: int, by: str): Prize =
  { ...p, prizeIds: p.prizeIds.append({ owner: by, id: prizeId }) }
pure def alwaysPrizeIdsPerOwner(p: Prize): bool =
  p.prizeIds.every(k => p.prizeIds.select(o => o.owner == k.owner and o.id == k.id).length() == 1 and k.id > 0)
    and (p.created implies idTaken(p, p.prizeId, p.owner))
pure def alwaysPrizeWellFormed(p: Prize): bool = p.created implies
  (p.configured and p.owner != "" and p.mint != "" and p.windowEnd > p.windowStart and p.stated > 0
    and p.payoutDeadline >= p.windowEnd + minPayoutPeriod and p.payoutDeadline <= p.windowEnd + maxPayoutPeriod)
pure def alwaysUncreatedEmpty(p: Prize): bool = not(p.created) implies
  (p.deposited == 0 and p.balance == 0 and p.awards.length() == 0 and p.split.round == 0 and p.bindings.length() == 0
    and p.staging.length() == 0 and p.batches.length() == 0 and p.prizeId == 0)
pure def sometimesSameIdTwoOwners(p: Prize): bool =
  p.created and p.prizeIds.some(k => k.id == p.prizeId and k.owner != p.owner)
```

### Anyone deposits the exact amount until the window ends, and a deposit gives no refund right

Only `deposit` credits free funds; a plain token transfer to the vault raises
its balance and credits nothing.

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

### Every credited unit stays in exactly one bucket and the vault covers them all

Reserved lists hold the part of a committed split or picks batch whose awards
are not committed yet.

```quint
pure def unpaidPrincipal(awards: List[Award]): int =
  awards.foldl(0, (s, a) => if (a.paid or a.reclaimed) s else s + a.gross - a.fee)
pure def unpaidFees(awards: List[Award]): int = awards.foldl(0, (s, a) => if (a.paid or a.reclaimed) s else s + a.fee)
pure def splitRemainder(s: SplitRound): int = if (s.committed and not(s.released)) s.total - s.awarded else 0
pure def batchRemainder(bs: List[Batch]): int = bs.foldl(0, (t, b) => if (b.released) t else t + b.total - b.awarded)
pure def alwaysConserved(p: Prize): bool = p.deposited == p.free + p.reservedLists + p.reservedPrincipal
  + p.reservedFees + p.paid + p.payoutFees + p.grossWithdrawn
pure def alwaysBalanceCovers(p: Prize): bool = p.balance == p.free + p.reservedLists + p.reservedPrincipal
  + p.reservedFees + p.accruedFees + p.unsolicited
pure def alwaysFeesAccounted(p: Prize): bool = p.accruedFees + p.claimedFees == p.payoutFees + p.withdrawalFees
  and p.ownerRefunded + p.withdrawalFees == p.grossWithdrawn
pure def alwaysReservedMatchesAwards(p: Prize): bool =
  p.reservedPrincipal == unpaidPrincipal(p.awards) and p.reservedFees == unpaidFees(p.awards)
pure def alwaysListsReserved(p: Prize): bool = p.reservedLists == splitRemainder(p.split) + batchRemainder(p.batches)
pure def alwaysNonnegative(p: Prize): bool = p.free >= 0 and p.reservedLists >= 0 and p.deposited >= 0
  and p.reservedPrincipal >= 0 and p.reservedFees >= 0 and p.paid >= 0 and p.payoutFees >= 0
  and p.grossWithdrawn >= 0 and p.withdrawalFees >= 0 and p.accruedFees >= 0 and p.claimedFees >= 0
  and p.ownerRefunded >= 0 and p.balance >= 0 and p.unsolicited >= 0
```

## Story: Stage an award list on chain

### Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before

`open_staging` opens one staging account per prize and signer, so nobody can
spoil another's list. `stage_entries` appends at least one entry; each needs a
positive actor ID and gross and a source strictly greater than the last one
staged, so no source repeats within a list, and a list holds at most 500
entries. The program folds each entry into the list's count, total and Merkle
root as it arrives, so a list with a bad entry is never staged and its root is
never taken on trust. `close_staging` closes it and returns the rent; a
proposal or a picks commit closes it too (operator decision, 10 December
2026).

```quint
pure def hasStaging(p: Prize, stager: str): bool = p.staging.some(s => s.stager == stager)
pure def stagedBy(p: Prize, stager: str): List[Entry] =
  p.staging.foldl(List(), (acc, s) => if (s.stager == stager) s.entries else acc)
pure def withoutStaging(p: Prize, stager: str): List[Staged] = p.staging.select(s => s.stager != stager)
pure def totalOf(entries: List[Entry]): int = entries.foldl(0, (s, e) => s + e.gross)
pure def risingSources(entries: List[Entry]): bool =
  entries.foldl(0, (previous, e) => if (previous >= 0 and e.source > previous) e.source else -1) >= 0
pure def firstSource(entries: List[Entry]): int = entries.foldl(0, (earliest, e) => if (earliest == 0) e.source else earliest)
pure def lastSource(entries: List[Entry]): int = entries.foldl(0, (latest, e) => e.source)
pure def wellFormedList(entries: List[Entry]): bool =
  entries.length() <= maxListEntries and risingSources(entries) and entries.every(e => e.actor > 0 and e.gross > 0)
pure def canOpenStaging(p: Prize, by: str): bool = p.created and by != "" and not(hasStaging(p, by))
pure def openStaging(p: Prize, by: str): Prize = { ...p, staging: p.staging.append({ stager: by, entries: List() }) }
pure def canStageEntries(p: Prize, entries: List[Entry], by: str): bool =
  hasStaging(p, by) and entries.length() > 0 and wellFormedList(stagedBy(p, by).concat(entries))
pure def stageEntries(p: Prize, entries: List[Entry], by: str): Prize =
  { ...p, staging: p.staging.foldl(List(), (acc, s) =>
    acc.append(if (s.stager == by) { ...s, entries: s.entries.concat(entries) } else s)) }
pure def canCloseStaging(p: Prize, by: str): bool = hasStaging(p, by)
pure def closeStaging(p: Prize, by: str): Prize = { ...p, staging: withoutStaging(p, by) }
pure def alwaysStagingWellFormed(p: Prize): bool = p.staging.every(s =>
  s.stager != "" and p.staging.select(o => o.stager == s.stager).length() == 1 and wellFormedList(s.entries))
pure def sometimesStaged(p: Prize): bool = p.staging.some(s => s.entries.length() > 1)
```

## Story: Award the prize only after the window closes

### Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop

`propose_split` is for a split prize and takes the proposer's own staging
account. The split signer signs, over the program, the prize, the network,
the root, total and count the program computed and the next round. The list
is non-empty and its total fits the free funds. A new round is accepted only
when none exists or the last was objected or voided, never once a split is
committed, and not in the last 72 hours before the backstop, so every
accepted proposal can be committed before it. The staging account closes.

```quint
pure def splitPending(p: Prize): bool =
  p.split.round > 0 and not(p.split.objected) and not(p.split.committed) and not(p.split.voided)
pure def canProposeSplit(p: Prize, attested: bool, by: str): bool =
  val entries = stagedBy(p, by)
  p.created and p.rule == Split and not(p.frozen) and p.now >= p.windowEnd
    and p.now < p.windowEnd + backstop - splitReview and hasStaging(p, by) and entries.length() > 0
    and totalOf(entries) <= p.free and (p.split.round == 0 or ((p.split.objected or p.split.voided)
      and not(p.split.committed))) and attested
pure def proposeSplit(p: Prize, attested: bool, by: str): Prize =
  val entries = stagedBy(p, by)
  { ...p, staging: withoutStaging(p, by), split: { round: p.split.round + 1, entries: entries,
    total: totalOf(entries), proposedAt: p.now, committedAt: 0, awarded: 0, objected: false, voided: false,
    committed: false, released: false } }
pure def alwaysSplitWellFormed(p: Prize): bool = if (p.split.round > 0)
  (p.rule == Split and p.split.proposedAt >= p.windowEnd and p.split.proposedAt <= p.now
    and p.split.entries.length() > 0 and wellFormedList(p.split.entries) and p.split.total == totalOf(p.split.entries)
    and not(p.split.objected and p.split.committed) and not(p.split.voided and p.split.committed)
    and not(p.split.voided and p.split.objected) and (p.split.released implies p.split.committed)
    and (p.split.committed implies (p.split.committedAt >= p.split.proposedAt + splitReview
      and p.split.committedAt <= p.now))
    and p.split.awarded >= 0 and p.split.awarded <= p.split.total)
  else p.split == noSplit
pure def alwaysProposalCommittableBeforeBackstop(p: Prize): bool =
  p.split.round > 0 implies p.split.proposedAt + splitReview < p.windowEnd + backstop
pure def alwaysPendingSplitFits(p: Prize): bool =
  (splitPending(p) and p.now < p.windowEnd + backstop) implies p.split.total <= p.free
pure def sometimesSplitProposed(p: Prize): bool = p.split.round > 0
```

### The owner objects to one split proposal per prize, during its 72-hour review, and an objection never opens the lock

```quint
pure def canObjectSplit(p: Prize, by: str): bool =
  p.created and by == p.owner and splitPending(p) and p.objections == 0 and p.now < p.split.proposedAt + splitReview
pure def objectSplit(p: Prize, by: str): Prize = { ...p, split: { ...p.split, objected: true }, objections: 1 }
pure def alwaysOneObjection(p: Prize): bool = p.objections >= 0 and p.objections <= 1
  and (p.split.objected implies p.objections == 1)
pure def sometimesObjected(p: Prize): bool = p.objections == 1
```

### While frozen, the registrar voids a pending split before it is committed

A voided round never commits and a new round may be proposed. Voiding uses no
objection and opens no lock.

```quint
pure def canVoidSplit(p: Prize, by: str): bool = p.created and p.frozen and by == p.registrar and splitPending(p)
pure def voidSplit(p: Prize, by: str): Prize = { ...p, split: { ...p.split, voided: true } }
pure def stepVoidOnlyByFrozenRegistrar(before: Prize, after: Prize): bool =
  (after.split.voided and not(before.split.voided) and after.split.round == before.split.round) implies
    (before.frozen and not(before.split.committed) and after.objections == before.objections)
pure def sometimesSplitVoided(p: Prize): bool = p.split.voided
pure def sometimesCommittedAfterVoid(p: Prize): bool = p.split.committed and p.split.round > 1 and p.objections == 0
```

### Anyone commits the proposed split once its 72-hour review has passed without an objection or a void, which reserves its whole total at once

`commit_split` moves the split's total from free funds into the split's
reservation and records the commit time; from then the owner has no say over
the awards. A committed split is one flag, so the lock's question "is the
split committed?" has one answer (operator decision, 10 December 2026).

```quint
pure def canCommitSplit(p: Prize): bool =
  p.created and not(p.frozen) and splitPending(p) and p.now >= p.split.proposedAt + splitReview
    and p.split.total <= p.free
pure def commitSplit(p: Prize): Prize =
  { ...p, free: p.free - p.split.total, reservedLists: p.reservedLists + p.split.total,
    split: { ...p.split, committed: true, committedAt: p.now } }
pure def stepSplitCommitsAfterReview(before: Prize, after: Prize): bool =
  (after.split.committed and not(before.split.committed)) implies
    (not(before.split.objected) and not(before.split.voided) and not(before.frozen)
      and before.now >= before.split.proposedAt + splitReview)
pure def sometimesSplitCommitted(p: Prize): bool = p.split.committed
```

### The owner commits attested picks from its own staged list between the window end and the payout deadline, and the batch reserves its total at once

`commit_picks` is for a sponsor-picks prize and takes the owner's own staging
account. A batch holds 1 to 50 entries, carries the split signer's
attestation of its root, total, count and the next consecutive batch number,
fits the free funds, and its first source is above every source of earlier
batches, so no source repeats across batches. Its total moves into the
batch's reservation at once and the staging account closes. It is refused
while frozen.

```quint
pure def canCommitPicks(p: Prize, batch: int, attested: bool, by: str): bool =
  val entries = stagedBy(p, by)
  p.created and by == p.owner and p.rule == SponsorPicks and not(p.frozen) and p.now >= p.windowEnd
    and p.now < p.payoutDeadline and batch == p.batches.length() + 1 and hasStaging(p, by)
    and entries.length() > 0 and entries.length() <= maxPicksEntries and totalOf(entries) <= p.free
    and firstSource(entries) > p.lastPickSource and attested
pure def commitPicks(p: Prize, batch: int, attested: bool, by: str): Prize =
  val entries = stagedBy(p, by)
  { ...p, staging: withoutStaging(p, by), free: p.free - totalOf(entries),
    reservedLists: p.reservedLists + totalOf(entries), lastPickSource: lastSource(entries),
    batches: p.batches.append({ batch: batch, entries: entries, total: totalOf(entries), committedAt: p.now,
      awarded: 0, released: false }) }
pure def allPicks(p: Prize): List[Entry] = p.batches.foldl(List(), (acc, b) => acc.concat(b.entries))
pure def alwaysBatchesWellFormed(p: Prize): bool =
  (p.batches.length() > 0 implies p.rule == SponsorPicks) and risingSources(allPicks(p))
    and p.lastPickSource == lastSource(allPicks(p))
    and p.batches.every(b => p.batches.select(o => o.batch <= b.batch).length() == b.batch
      and p.batches.select(o => o.batch == b.batch).length() == 1 and b.entries.length() > 0 and b.entries.length() <= maxPicksEntries and b.total == totalOf(b.entries)
      and b.committedAt >= p.windowEnd and b.committedAt < p.payoutDeadline and b.committedAt <= p.now
      and b.awarded >= 0
      and b.awarded <= b.total and wellFormedList(b.entries))
pure def stepPicksBeforePayoutDeadline(before: Prize, after: Prize): bool =
  after.batches.length() > before.batches.length() implies
    (before.rule == SponsorPicks and before.now >= before.windowEnd and before.now < before.payoutDeadline)
pure def sometimesPicksCommitted(p: Prize): bool = p.batches.length() > 0
pure def sometimesTwoBatches(p: Prize): bool = p.batches.length() > 1
```

### Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time

`commit_split_award` and `commit_pick_award` prove one entry against the
list's root and create its award account, paid for by the caller and keyed by
the prize and the entry's source, so each source is awarded once per prize.
The award's gross moves from the list's reservation into reserved principal
and its 2% fee, rounded up. The award records its list's commit time, not the
time it was itself committed, so a slow keeper never extends the 365-day
reclaim clock (operator decision, 10 December 2026). Refused while frozen and
once the list's remainder has been released.

```quint
pure val noAward: Award = { source: 0, actor: 0, gross: 0, fee: 0, listNo: 0, committedAt: 0, paid: false,
  reclaimed: false }
pure def awardFor(awards: List[Award], source: int): Award =
  awards.foldl(noAward, (found, a) => if (a.source == source) a else found)
pure def withAward(awards: List[Award], updated: Award): List[Award] =
  awards.foldl(List(), (acc, a) => acc.append(if (a.source == updated.source) updated else a))
pure val noBatch: Batch = { batch: 0, entries: List(), total: 0, committedAt: 0, awarded: 0, released: false }
pure def batchFor(bs: List[Batch], batch: int): Batch = bs.foldl(noBatch, (found, b) => if (b.batch == batch) b else found)
pure def awardedFrom(awards: List[Award], listNo: int): int =
  awards.foldl(0, (s, a) => if (a.listNo == listNo) s + a.gross else s)
pure def recordAward(entry: Entry, p: Prize, listNo: int, committedAt: int): Prize =
  val fee = M::ordinaryFee(entry.gross)
  { ...p, reservedLists: p.reservedLists - entry.gross, reservedPrincipal: p.reservedPrincipal + entry.gross - fee,
    reservedFees: p.reservedFees + fee, awards: p.awards.append({ source: entry.source, actor: entry.actor,
      gross: entry.gross, fee: fee, listNo: listNo, committedAt: committedAt, paid: false, reclaimed: false }) }
pure def canCommitSplitAward(p: Prize, entry: Entry): bool =
  p.created and not(p.frozen) and p.split.committed and not(p.split.released) and p.split.entries.includes(entry)
    and awardFor(p.awards, entry.source).actor == 0 and p.split.awarded + entry.gross <= p.split.total
pure def commitSplitAward(p: Prize, entry: Entry): Prize =
  val q = recordAward(entry, p, 0, p.split.committedAt)
  { ...q, split: { ...q.split, awarded: q.split.awarded + entry.gross } }
pure def canCommitPickAward(p: Prize, batch: int, entry: Entry): bool =
  val b = batchFor(p.batches, batch)
  p.created and not(p.frozen) and batch > 0 and b.batch == batch and not(b.released) and b.entries.includes(entry)
    and awardFor(p.awards, entry.source).actor == 0 and b.awarded + entry.gross <= b.total
pure def commitPickAward(p: Prize, batch: int, entry: Entry): Prize =
  val b = batchFor(p.batches, batch)
  val q = recordAward(entry, p, batch, b.committedAt)
  { ...q, batches: q.batches.foldl(List(), (acc, x) =>
    acc.append(if (x.batch == batch) { ...x, awarded: x.awarded + entry.gross } else x)) }
pure def alwaysAwardsWellFormed(p: Prize): bool = p.awards.every(a =>
  p.awards.select(o => o.source == a.source).length() == 1 and a.actor > 0 and a.gross > 0 and a.source > 0
    and a.fee == M::ordinaryFee(a.gross) and a.committedAt >= p.windowEnd and a.committedAt <= p.now
    and not(a.paid and a.reclaimed)
    and (if (a.listNo == 0) (p.split.committed and a.committedAt == p.split.committedAt
      and p.split.entries.includes({ actor: a.actor, gross: a.gross, source: a.source }))
      else (batchFor(p.batches, a.listNo).batch == a.listNo
        and a.committedAt == batchFor(p.batches, a.listNo).committedAt
        and batchFor(p.batches, a.listNo).entries.includes({ actor: a.actor, gross: a.gross, source: a.source }))))
pure def alwaysAwardedMatchesAwards(p: Prize): bool = p.split.awarded == awardedFrom(p.awards, 0)
  and p.batches.every(b => b.awarded == awardedFrom(p.awards, b.batch))
pure def stepAwardsOnlyFromCommittedLists(before: Prize, via: str, after: Prize): bool =
  after.awards.length() > before.awards.length() implies
    (via == "commitSplitAward" or via == "commitPickAward")
pure def sometimesAwardCommitted(p: Prize): bool = p.awards.length() > 0
pure def sometimesAwardCommittedLate(p: Prize): bool = p.awards.some(a => a.committedAt < p.now - day)
```

### From 365 days after a list's commit, or 730 days while frozen, the owner returns its uncommitted remainder to free funds once, and no later award of that list commits

`release_uncommitted_split` and `release_uncommitted_picks` move the part of
a committed list whose awards were never committed from its reservation to
free funds and mark the list released. With every entry checked at staging
this should not be needed; it exists so no money is held for good (operator
decision, 10 December 2026). Committed awards are untouched. Both are refused
while frozen until 730 days after the list's commit.

```quint
pure def canReleaseUncommittedSplit(p: Prize, by: str): bool =
  p.created and by == p.owner and p.split.committed and not(p.split.released)
    and p.now >= p.split.committedAt + unclaimedAfter
    and (not(p.frozen) or p.now >= p.split.committedAt + frozenLongStop)
pure def releaseUncommittedSplit(p: Prize, by: str): Prize =
  val amount = p.split.total - p.split.awarded
  { ...p, reservedLists: p.reservedLists - amount, free: p.free + amount, split: { ...p.split, released: true } }
pure def canReleaseUncommittedPicks(p: Prize, batch: int, by: str): bool =
  val b = batchFor(p.batches, batch)
  p.created and by == p.owner and batch > 0 and b.batch == batch and not(b.released)
    and p.now >= b.committedAt + unclaimedAfter
    and (not(p.frozen) or p.now >= b.committedAt + frozenLongStop)
pure def releaseUncommittedPicks(p: Prize, batch: int, by: str): Prize =
  val b = batchFor(p.batches, batch)
  { ...p, reservedLists: p.reservedLists - (b.total - b.awarded), free: p.free + (b.total - b.awarded),
    batches: p.batches.foldl(List(), (acc, x) => acc.append(if (x.batch == batch) { ...x, released: true } else x)) }
pure def stepReleaseAfterAYear(before: Prize, after: Prize): bool =
  ((after.split.released and not(before.split.released))
    implies before.now >= before.split.committedAt + unclaimedAfter)
  and after.batches.every(b => (b.released and not(batchFor(before.batches, b.batch).released))
    implies before.now >= b.committedAt + unclaimedAfter)
pure def stepFrozenReleaseOnlyAtLongStop(before: Prize, after: Prize): bool = before.frozen implies (
  ((after.split.released and not(before.split.released))
    implies before.now >= before.split.committedAt + frozenLongStop)
  and after.batches.every(b => (b.released and not(batchFor(before.batches, b.batch).released))
    implies before.now >= b.committedAt + frozenLongStop))
pure def sometimesSplitReleased(p: Prize): bool = p.split.released
pure def sometimesPicksReleased(p: Prize): bool = p.batches.some(b => b.released and b.awarded < b.total)
```

## Story: Pay awards and release what is left

### The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline

`bind_wallet` needs the identity authority and the destination wallet as
signers, the actor's current version, a nonzero claim digest and an expiry not
in the past; the wallet may not be the prize, its vault or the identity
authority. A first binding is payable at once; a
replacement waits three days, and until then the binding in force before it
stays payable. The owner cancels a replacement that has not activated at any
time, and the cancel is counted even while a live binding is behind it, so the
owner cannot keep an actor on an old wallet by cancelling every replacement
(operator decision, 10 December 2026). An active
binding is cancelled only by the owner, only from the payout deadline, only for
the latest unpaid uncancelled version, inside its review window (activation
plus the binding delay) or the commit window of an award of this actor that
the owner names (its commit time plus the binding delay), and at most three
counted cancels between payments unless an identity rotation is pending.

```quint
pure val noBinding: Binding = { actor: 0, version: 0, activatesAt: 0, cancelled: false, prior: 0, paidVersion: 0,
  cancels: 0 }
pure def bindingFor(bs: List[Binding], actor: int): Binding =
  bs.foldl(noBinding, (found, b) => if (b.actor == actor) b else found)
pure def withBinding(bs: List[Binding], b: Binding): List[Binding] =
  if (bs.some(x => x.actor == b.actor)) bs.foldl(List(), (acc, x) => acc.append(if (x.actor == b.actor) b else x))
  else bs.append(b)
pure def payableVersion(p: Prize, b: Binding): int =
  if (p.now < b.activatesAt) b.prior else if (b.cancelled) 0 else b.version
pure def canBindWallet(p: Prize, actor: int, expectedVersion: int, walletSigned: bool, by: str): bool =
  p.created and not(p.frozen) and by == p.identity and actor > 0 and walletSigned
    and bindingFor(p.bindings, actor).version == expectedVersion
pure def bindWallet(p: Prize, actor: int, expectedVersion: int, walletSigned: bool, by: str): Prize =
  val old = bindingFor(p.bindings, actor)
  val updated = if (old.version == 0) { ...old, actor: actor, version: 1, activatesAt: p.now, cancelled: false, prior: 0 }
    else { ...old, version: old.version + 1, activatesAt: p.now + rebindDelay, cancelled: false,
      prior: if (p.now < old.activatesAt) old.prior else if (old.cancelled) 0 else old.version }
  { ...p, bindings: withBinding(p.bindings, updated) }
pure def pendingReplacement(p: Prize, b: Binding): bool = b.version > 0 and not(b.cancelled) and p.now < b.activatesAt
pure def canCancelBinding(p: Prize, actor: int, expectedVersion: int, source: int, by: str): bool =
  val b = bindingFor(p.bindings, actor)
  val a = awardFor(p.awards, source)
  val countable = p.pendingIdentity != "" or b.cancels < maxCancels
  p.created and by == p.owner and b.version > 0 and b.version == expectedVersion and not(b.cancelled)
    and b.version != b.paidVersion and (source == 0 or a.actor == actor)
    and countable and (pendingReplacement(p, b) or (p.now >= p.payoutDeadline
      and (p.now < b.activatesAt + p.bindingDelay or (source != 0 and p.now < a.committedAt + p.bindingDelay))))
pure def cancelBinding(p: Prize, actor: int, expectedVersion: int, source: int, by: str): Prize =
  val b = bindingFor(p.bindings, actor)
  val cancels = if (p.pendingIdentity != "") b.cancels else b.cancels + 1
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
pure def stepEveryCancelCounts(before: Prize, via: str, after: Prize): bool =
  via == "cancelBinding" implies after.bindings.every(b =>
    (b.cancelled and not(bindingFor(before.bindings, b.actor).cancelled) and before.pendingIdentity == "")
      implies b.cancels == bindingFor(before.bindings, b.actor).cancels + 1)
pure def sometimesPendingCancelled(p: Prize): bool =
  p.bindings.some(b => b.activatesAt == never and b.prior > 0 and b.cancels == 1)
pure def sometimesUncoveredPendingCancelCounted(p: Prize): bool =
  p.bindings.some(b => b.activatesAt == never and b.prior == 0 and b.cancels > 1)
pure def sometimesCancelledInCommitWindow(p: Prize): bool = p.bindingDelay > 0 and p.bindings.some(b =>
  b.cancelled and b.activatesAt != never and b.activatesAt + p.bindingDelay <= p.now and b.cancels == 1)
```

### While frozen, the registrar voids an actor's bindings so none of them pays

`void_binding` cancels the actor's latest binding, active or waiting, and
clears the binding in force before it. The actor's awards stay committed and
unpaid; the next binding is a replacement and waits three days.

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

### Anyone pays a committed award to the wallet of its actor's payable binding, at the version the caller names

The caller chooses neither the amount nor the destination: the net goes to
the associated token account of the payable binding's wallet, created at the
caller's cost when missing, and the fee accrues. Payment waits for the award's
commit time plus the binding delay and is refused while frozen.

```quint
pure def canPay(p: Prize, source: int, expectedVersion: int): bool =
  val a = awardFor(p.awards, source)
  val b = bindingFor(p.bindings, a.actor)
  p.created and not(p.frozen) and a.actor != 0 and not(a.paid) and not(a.reclaimed)
    and p.now >= a.committedAt + p.bindingDelay and payableVersion(p, b) > 0
    and payableVersion(p, b) == expectedVersion
pure def pay(p: Prize, source: int, expectedVersion: int): Prize =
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
    and after.split.round == before.split.round and after.split.committed == before.split.committed
    and after.batches.length() == before.batches.length()
    and after.bindings.every(b => bindingFor(before.bindings, b.actor).version == b.version))
pure def sometimesPaid(p: Prize): bool = p.paid > 0
pure def sometimesPaidPriorDuringReplacement(p: Prize): bool =
  p.bindings.some(b => p.now < b.activatesAt and b.prior > 0 and b.paidVersion == b.prior)
```

### The owner withdraws nothing while the prize is locked

Free funds return to the owner, less the 2% fee rounded up, only from the
window end plus 90 days, or before that from the payout deadline: for a
sponsor-picks prize always, and for a split prize only once its split is
committed, as `withdraw_unused` reads it from the optional Split account.
Neither an objection nor a missing proposal opens a split prize early.
Reserved lists, reserved awards and accrued fees never return this way, and a
withdrawal is refused if the vault holds less than the prize accounts for.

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
pure def lawSplitPrizeHeldUntilCommitOrBackstop(p: Prize): bool =
  (p.rule == Split and not(p.split.committed) and p.now < p.windowEnd + backstop) implies not(withdrawable(p))
pure def sometimesWithdrawn(p: Prize): bool = p.grossWithdrawn > 0
pure def sometimesWithdrawnAtBackstop(p: Prize): bool = p.grossWithdrawn > 0 and splitPending(p)
```

### An award unpaid 365 days after its list's commit, or 730 days while frozen, returns to free funds by the owner's call and is never paid

```quint
pure def canReclaimAward(p: Prize, source: int, by: str): bool =
  val a = awardFor(p.awards, source)
  p.created and by == p.owner and a.actor != 0 and not(a.paid) and not(a.reclaimed)
    and p.now >= a.committedAt + unclaimedAfter
    and (not(p.frozen) or p.now >= a.committedAt + frozenLongStop)
pure def reclaimAward(p: Prize, source: int, by: str): Prize =
  val a = awardFor(p.awards, source)
  { ...p, awards: withAward(p.awards, { ...a, reclaimed: true }), free: p.free + a.gross,
    reservedPrincipal: p.reservedPrincipal - (a.gross - a.fee), reservedFees: p.reservedFees - a.fee }
pure def stepReclaimAfterAYear(before: Prize, after: Prize): bool = after.awards.every(a =>
  not(a.reclaimed) or awardFor(before.awards, a.source).reclaimed
    or (before.now >= a.committedAt + unclaimedAfter and not(a.paid)))
pure def stepFrozenReclaimOnlyAtLongStop(before: Prize, after: Prize): bool = before.frozen implies after.awards.every(a =>
  not(a.reclaimed) or awardFor(before.awards, a.source).reclaimed
    or before.now >= a.committedAt + frozenLongStop)
pure def stepReclaimedNeverPaid(before: Prize, after: Prize): bool = after.awards.every(a =>
  not(awardFor(before.awards, a.source).reclaimed) or (a.reclaimed and not(a.paid)))
pure def sometimesReclaimed(p: Prize): bool = p.awards.some(a => a.reclaimed)
pure def sometimesReclaimedWhileFrozen(p: Prize): bool =
  p.frozen and p.awards.some(a => a.reclaimed and p.now >= a.committedAt + frozenLongStop)
```

### Anyone moves accrued fees to a token account the fee recipient owns

```quint
pure def canClaimFees(p: Prize, recipient: str): bool = p.created and p.accruedFees > 0 and recipient == p.feeRecipient
pure def claimFees(p: Prize, recipient: str): Prize =
  { ...p, claimedFees: p.claimedFees + p.accruedFees, balance: p.balance - p.accruedFees, accruedFees: 0 }
pure def sometimesFeesClaimed(p: Prize): bool = p.claimedFees > 0
```

### Simulation samples cover both rules, staging, the lock, the review, both releases, the freeze and replacements

These sets bound simulation only. The window ends at 1,000; the samples reach
the review end, a replacement's activation, a commit just before the payout
deadline, both payout deadlines, the last proposal time, the backstop, a
year after a commit and two years after one.

```quint
pure val registrarValues = Set("registrar", "attester")
pure val identityValues = Set("attester", "registrar")
pure val signerValues = Set("signer", "attester")
pure val feeRecipientValues = Set("fees", "attester")
pure val networkValues = Set(0, 7)
pure val delayValues = Set(0, 86400, 1209601)
pure val successorValues = Set("nextAttester", "registrar", "fees", "signer")
pure val byValues = Set("deployer", "sponsor", "registrar", "attester", "keeper", "nextAttester", "other")
pure val prizeIdValues = Set(0, 1, 2)
pure val mintValues = Set("usdc", "other", "")
pure val allowedValues = Set(true, false)
pure val admittedValues = Set(true, false)
pure val windowStartValues = Set(1, 2000)
pure val windowEndValues = Set(1000)
pure val payoutDeadlineValues = Set(1210600, 7777000, 8641000)
pure val ruleValues = Set(Split, SponsorPicks)
pure val statedValues = Set(0, 100)
pure val amountValues = Set(54, 100)
pure val transferExactValues = Set(true, false)
pure val entriesValues = Set(List(),
  List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
  List({ actor: 1, gross: 50, source: 10 }),
  List({ actor: 2, gross: 4, source: 11 }),
  List({ actor: 1, gross: 50, source: 12 }),
  List({ actor: 0, gross: 50, source: 13 }),
  List({ actor: 1, gross: 50, source: 13 }, { actor: 1, gross: 50, source: 13 }))
pure val entryValues = Set({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 },
  { actor: 1, gross: 50, source: 12 })
pure val batchValues = Set(1, 2)
pure val attestedValues = Set(true, false)
pure val actorValues = Set(1, 2)
pure val expectedVersionValues = Set(0, 1, 2)
pure val walletSignedValues = Set(true, false)
pure val sourceValues = Set(0, 10, 11, 12)
pure val recipientValues = Set("fees", "other")
pure val grossValues = Set(0, 46, 50, 100)
pure val timestampValues = Set(500, 1000, 260200, 260201, 1200000, 1210600, 7517800, 7777000, 39400000, 63100000)
pure val weight_deposit = 4
pure val weight_stageEntries = 4
pure val weight_proposeSplit = 4
pure val weight_commitSplit = 4
pure val weight_commitSplitAward = 5
pure val weight_commitPicks = 4
pure val weight_commitPickAward = 5
pure val weight_bindWallet = 4
pure val weight_pay = 5
pure val weight_tick = 3
pure val eval_witness_sometimesPicksCommitted = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"))
pure val eval_witness_sometimesSplitProposed = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"))
pure val eval_witness_sometimesWithdrawn = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("tick", 1210600, "other"),
  ("withdrawUnused", 46, "sponsor"))
pure val eval_witness_sometimesSplitCommitted = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("tick", 260200, "other"),
  ("commitSplit", "other"))
pure val eval_witness_sometimesAwardCommitted = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("tick", 260200, "other"),
  ("commitSplit", "other"),
  ("commitSplitAward", { actor: 2, gross: 4, source: 11 }, "keeper"))
pure val eval_witness_sometimesAwardCommittedLate = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("tick", 260200, "other"),
  ("commitSplit", "other"),
  ("tick", 1210600, "other"),
  ("commitSplitAward", { actor: 1, gross: 50, source: 10 }, "keeper"))
pure val eval_witness_sometimesSplitReleased = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("tick", 260200, "other"),
  ("commitSplit", "other"),
  ("commitSplitAward", { actor: 1, gross: 50, source: 10 }, "keeper"),
  ("tick", 39400000, "other"),
  ("releaseUncommittedSplit", "sponsor"))
pure val eval_witness_sometimesPaid = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("commitPickAward", 1, { actor: 1, gross: 50, source: 12 }, "keeper"),
  ("bindWallet", 1, 0, true, "attester"),
  ("pay", 12, 1, "keeper"))
pure val eval_witness_sometimesFeesClaimed = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("commitPickAward", 1, { actor: 1, gross: 50, source: 12 }, "keeper"),
  ("bindWallet", 1, 0, true, "attester"),
  ("pay", 12, 1, "keeper"),
  ("claimFees", "fees", "keeper"))
pure val eval_witness_sometimesPaidPriorDuringReplacement = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("bindWallet", 1, 0, true, "attester"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("commitPickAward", 1, { actor: 1, gross: 50, source: 12 }, "keeper"),
  ("bindWallet", 1, 1, true, "attester"),
  ("pay", 12, 1, "keeper"))
pure val eval_witness_sometimesTwoBatches = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 2, gross: 4, source: 11 }), "sponsor"),
  ("commitPicks", 2, true, "sponsor"))
pure val eval_witness_sometimesPicksReleased = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("commitPickAward", 1, { actor: 2, gross: 4, source: 11 }, "keeper"),
  ("tick", 39400000, "other"),
  ("releaseUncommittedPicks", 1, "sponsor"))
pure val eval_witness_sometimesReclaimed = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("commitPickAward", 1, { actor: 1, gross: 50, source: 12 }, "keeper"),
  ("tick", 39400000, "other"),
  ("reclaimAward", 12, "sponsor"))
pure val eval_witness_sometimesReclaimedWhileFrozen = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "sponsor"),
  ("tick", 1000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("commitPickAward", 1, { actor: 1, gross: 50, source: 12 }, "keeper"),
  ("freeze", "registrar"),
  ("tick", 63100000, "other"),
  ("reclaimAward", 12, "sponsor"))
pure val eval_witness_sometimesPendingCancelled = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("bindWallet", 1, 0, true, "attester"),
  ("bindWallet", 1, 1, true, "attester"),
  ("cancelBinding", 1, 2, 0, "sponsor"))
pure val eval_witness_sometimesUncoveredPendingCancelCounted = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 86400, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("tick", 1210600, "other"),
  ("bindWallet", 1, 0, true, "attester"),
  ("cancelBinding", 1, 1, 0, "sponsor"),
  ("bindWallet", 1, 1, true, "attester"),
  ("cancelBinding", 1, 2, 0, "sponsor"))
pure val eval_witness_sometimesCancelledInCommitWindow = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 86400, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, SponsorPicks, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("bindWallet", 1, 0, true, "attester"),
  ("openStaging", "sponsor"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "sponsor"),
  ("tick", 1200000, "other"),
  ("commitPicks", 1, true, "sponsor"),
  ("commitPickAward", 1, { actor: 1, gross: 50, source: 12 }, "keeper"),
  ("tick", 1210600, "other"),
  ("cancelBinding", 1, 1, 12, "sponsor"))
pure val eval_witness_sometimesBindingVoided = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("bindWallet", 1, 0, true, "attester"),
  ("bindWallet", 1, 1, true, "attester"),
  ("freeze", "registrar"),
  ("voidBinding", 1, "registrar"))
pure val eval_witness_sometimesObjected = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("objectSplit", "sponsor"))
pure val eval_witness_sometimesSplitVoided = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("freeze", "registrar"),
  ("voidSplit", "registrar"))
pure val eval_witness_sometimesCommittedAfterVoid = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("freeze", "registrar"),
  ("voidSplit", "registrar"),
  ("unfreeze", "registrar"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), "keeper"),
  ("proposeSplit", true, "keeper"),
  ("tick", 260200, "other"),
  ("commitSplit", "other"))
pure val eval_witness_sometimesWithdrawnAtBackstop = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("deposit", 100, true, "other"),
  ("openStaging", "keeper"),
  ("stageEntries", List({ actor: 1, gross: 50, source: 12 }), "keeper"),
  ("tick", 1000, "other"),
  ("proposeSplit", true, "keeper"),
  ("tick", 7777000, "other"),
  ("withdrawUnused", 46, "sponsor"))
pure val eval_witness_sometimesMintDisallowed = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("setAllowedMint", "usdc", false, false, "registrar"))
pure val eval_witness_sometimesImmutable = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("removeUpgradeAuthority", "deployer"))
pure val eval_witness_sometimesIdentityRotated = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("proposeIdentityAuthority", "nextAttester", "registrar"),
  ("tick", 1210600, "other"),
  ("executeIdentityRotation", "other"))
pure val eval_witness_sometimesSplitSignerRotated = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("proposeSplitSigner", "nextAttester", "registrar"),
  ("tick", 1210600, "other"),
  ("executeSplitSignerRotation", "other"))
pure val eval_witness_sometimesRegistrarTransferred = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("proposeRegistrar", "nextAttester", "registrar"),
  ("tick", 1210600, "other"),
  ("acceptRegistrar", "nextAttester"))
pure val eval_witness_sometimesFrozen = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"),
  ("freeze", "registrar"))
pure val eval_witness_sometimesSameIdTwoOwners = (
  ("initializeConfig", "registrar", "attester", "signer", "fees", 7, 0, "deployer"),
  ("setAllowedMint", "usdc", true, true, "registrar"),
  ("createOtherPrize", 1, "other"),
  ("createPrize", 1, "usdc", 1, 1000, 1210600, Split, 100, "sponsor"))
```
