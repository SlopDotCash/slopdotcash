# Solana project escrow program

This specification owns the on-chain state of the `slop-escrow` Anchor
program in `packages/contracts/solana/programs/slop-escrow/src/lib.rs` and
its Token-2022 admission in `token_policy.rs` (PRD section 6). One state
holds the program's upgrade authority and build, the global `Config`, and
one `Project` with its vault, obligations, origins, monthly allocations,
settlement markers, wallet bindings, authorization receipts and vetoes. Keys are strings; `"project"`
and `"vault"` are the project and vault PDAs, and the empty string is the
default key. A required signer and the Ed25519 instruction that precedes an
attested instruction are booleans the chain adapter verifies; Merkle-sum
proofs are modeled by the allocation's leaves. A failed transfer fails the
whole transaction. Every project instruction deserializes the current
`Project` layout, so a project of an earlier build, 316 or 332 bytes,
accepts only `migrate_project`.

## Story: Pin the program's authorities

### The program upgrade authority writes the Config once with three distinct keys

`initialize_config` is signed by the program's upgrade authority and fixes
the identity authority, fee recipient and rotation authority, which are
nonzero and pairwise distinct; nothing changes or closes the Config. The
upgrade authority replaces the program's bytes, moves to another key, or is
revoked to make the program immutable. The earlier build, represented here
only by the project it created, is replaced by the current one.

```quint
import ledger as L from "./ledger"
import money as M from "../settlement/money"
type Build = LegacyBuild | CurrentBuild
type Layout = NoProject | LegacyLayout | PrePledgeLayout | CurrentLayout
type TokenKind = ClassicSpl | Token2022 | OtherProgram
type MintFacts = { kind: TokenKind, bytes: int, mintAuthority: bool, freezeAuthority: bool, extensions: List[str],
  pointerAuthority: bool, updateAuthority: bool, selfHosted: bool }
type AccountFacts = { kind: TokenKind, initialized: bool, extensions: List[str] }
type SolBinding = { actor: int, network: str, authority: str, destination: str, claim: int, version: int, boundAt: int,
  walletSigned: bool, paidVersion: int, vetoes: int }
type WalletProof = { actor: int, claim: int }
type Veto = { actor: int, version: int }
type Pledge = { period: int, amount: int, open: bool }
type Opening = { project: str, network: str, identity: str, feeRecipient: str, delay: int, rotationDelay: int,
  purpose: L::Purpose }
type MonthlyCommit = { period: int, root: str, total: int, frozenAt: int, leaves: List[L::Leaf], attested: bool,
  pledgeAccount: bool }
type BindingRequest = { actor: int, network: str, expectedVersion: int, claim: int, expiresAt: int, destination: str,
  walletSigned: bool, automatic: bool }
type PayRequest = { source: int, expectedVersion: int, destination: str, account: AccountFacts, transferOk: bool }
type SolMonth = { period: int, root: str, committed: int, total: int, released: int, frozenAt: int, cap: int,
  wholeReleased: bool, leaves: List[L::Leaf], settled: List[int] }
type Program = { build: Build, upgradeAuthority: str, now: int,
  configured: bool, configIdentity: str, configFee: str, rotationAuthority: str,
  layout: Layout, owner: str, project: str, network: str, purpose: L::Purpose, native: bool, mint: MintFacts, rent: int,
  identityAuthority: str, feeRecipient: str, bindingDelay: int, rotationDelay: int,
  pendingIdentity: str, rotationEffectiveAt: int, rotationConfirmed: bool,
  reserved: int, deposited: int, paid: int, payoutFees: int, withdrawnGross: int, withdrawalFees: int,
  accruedFees: int, monthlyOutstanding: int, monthlyCap: int, monthlyEnabled: bool,
  vaultAmount: int, unsolicited: int, claimedFees: int, ownerRefunded: int,
  awards: List[L::Award], monthlySources: List[int], months: List[SolMonth], bindings: List[SolBinding], vetoes: List[Veto],
  walletProofs: List[WalletProof], pledges: List[Pledge], pledged: int }
pure val maxDelay = 30 * 86400
pure val maxRotationDelay = 90 * 86400
pure val noMint: MintFacts = { kind: ClassicSpl, bytes: 0, mintAuthority: false, freezeAuthority: false, extensions: List(),
  pointerAuthority: false, updateAuthority: false, selfHosted: true }
pure val initial: Program = { build: LegacyBuild, upgradeAuthority: "upgrader", now: 1796342399,
  configured: false, configIdentity: "", configFee: "", rotationAuthority: "",
  layout: NoProject, owner: "", project: "", network: "", purpose: L::Ordinary, native: false, mint: noMint, rent: 0,
  identityAuthority: "", feeRecipient: "", bindingDelay: 0, rotationDelay: 0,
  pendingIdentity: "", rotationEffectiveAt: 0, rotationConfirmed: false,
  reserved: 0, deposited: 0, paid: 0, payoutFees: 0, withdrawnGross: 0, withdrawalFees: 0,
  accruedFees: 0, monthlyOutstanding: 0, monthlyCap: 0, monthlyEnabled: false,
  vaultAmount: 0, unsolicited: 0, claimedFees: 0, ownerRefunded: 0,
  awards: List(), monthlySources: List(), months: List(), bindings: List(), vetoes: List(),
  walletProofs: List(), pledges: List(), pledged: 0 }
pure def canUpgradeProgram(p: Program, by: str): bool = p.build == LegacyBuild and p.upgradeAuthority != "" and by == p.upgradeAuthority
pure def upgradeProgram(p: Program, by: str): Program = { ...p, build: CurrentBuild }
pure def canSetUpgradeAuthority(p: Program, successor: str, by: str): bool = p.upgradeAuthority != "" and by == p.upgradeAuthority
pure def setUpgradeAuthority(p: Program, successor: str, by: str): Program = { ...p, upgradeAuthority: successor }
pure def canInitializeConfig(p: Program, identity: str, feeRecipient: str, rotation: str, by: str): bool =
  p.build == CurrentBuild and not(p.configured) and p.upgradeAuthority != "" and by == p.upgradeAuthority
    and identity != "" and feeRecipient != "" and rotation != "" and identity != feeRecipient
    and rotation != identity and rotation != feeRecipient
pure def initializeConfig(p: Program, identity: str, feeRecipient: str, rotation: str, by: str): Program =
  { ...p, configured: true, configIdentity: identity, configFee: feeRecipient, rotationAuthority: rotation }
pure def canTick(p: Program, timestamp: int): bool = timestamp > p.now
pure def tick(p: Program, timestamp: int): Program = { ...p, now: timestamp }
pure def alwaysConfigSeparate(p: Program): bool = if (p.configured)
  p.configIdentity != "" and p.configFee != "" and p.rotationAuthority != "" and p.configIdentity != p.configFee
    and p.rotationAuthority != p.configIdentity and p.rotationAuthority != p.configFee
  else p.configIdentity == "" and p.configFee == "" and p.rotationAuthority == ""
pure def sometimesImmutable(p: Program): bool = p.build == CurrentBuild and p.configured and p.upgradeAuthority == ""
```

### Block time is positive

Awards record the cluster's `unix_timestamp` as their commitment time and
bindings as their binding time; both must be positive, and a live
cluster's timestamp is never zero.

```quint
pure def alwaysClockStarted(p: Program): bool = p.now > 0
```

## Story: Admit only the supported asset behavior

### A Token-2022 mint has at most metadata extensions and no active authority, and its token accounts at most ImmutableOwner

`admitted_mint` admits a classic SPL mint unchanged. A Token-2022 mint must
fit in 1,024 bytes, have no mint or freeze authority, and carry at most
`MetadataPointer` and `TokenMetadata`, once each, with no pointer or update
authority and metadata that names the mint itself; any other or unknown
extension refuses. `admitted_token_account` admits a classic account, or an
initialized Token-2022 account whose only extension is `ImmutableOwner`. A
token account must belong to the project's token program. Native SOL uses a
program-owned vault, never a wrapped token. The earlier build's project
holds a classic SPL mint, so every existing project's asset is admitted,
including one that has not migrated yet.

```quint
pure def admittedMint(m: MintFacts): bool = m.kind == ClassicSpl or (m.kind == Token2022
  and M::token2022Admissible(m.bytes, m.mintAuthority, m.freezeAuthority, m.pointerAuthority, m.updateAuthority,
    m.selfHosted, m.extensions, List())
  and m.extensions.length() <= 2 and m.extensions.every(x => m.extensions.select(y => y == x).length() == 1))
pure def admittedAccount(a: AccountFacts, kind: TokenKind): bool = a.kind == kind and (a.kind == ClassicSpl
  or (a.kind == Token2022 and a.initialized and a.extensions.length() <= 1 and a.extensions.every(x => x == "ImmutableOwner")))
pure def alwaysAdmittedAsset(p: Program): bool = p.layout != NoProject implies (p.native or admittedMint(p.mint))
pure def sometimesToken2022Funded(p: Program): bool = not(p.native) and p.mint.kind == Token2022 and p.deposited > 0
```

## Story: Create one project per owner, project ID and purpose

### The owner creates a token or native project with the Config's identity authority and fee recipient

`initialize` and `initialize_native` derive the project from the owner,
project ID and purpose, so a second project for that key fails. The
identity authority and fee recipient must be the Config's, nonzero and
distinct from each other and the owner, the fee recipient is not the project
itself, and the owner is not the rotation authority. Any project ID is accepted, the all-zero one included. The binding delay is zero through 30 days and the rotation delay
zero through 90 days; new deployments use zero. A native vault keeps its
rent-exempt minimum forever. The model passes the project ID, network,
identity authority, fee recipient, both delays and the purpose together as
one opening record.

```quint
pure def projectKeysValid(p: Program, identity: str, feeRecipient: str, delay: int, rotationDelay: int, by: str): bool =
  p.build == CurrentBuild and p.configured and p.layout == NoProject and by != ""
    and identity != "" and feeRecipient != "" and identity != by and identity != feeRecipient and feeRecipient != by
    and feeRecipient != "project" and by != p.rotationAuthority
    and identity == p.configIdentity and feeRecipient == p.configFee
    and delay >= 0 and delay <= maxDelay and rotationDelay >= 0 and rotationDelay <= maxRotationDelay
pure def opened(project: str, p: Program, network: str, identity: str, feeRecipient: str, delay: int,
  rotationDelay: int, purpose: L::Purpose, by: str): Program =
  { ...p, layout: CurrentLayout, owner: by, project: project, network: network, purpose: purpose,
    identityAuthority: identity, feeRecipient: feeRecipient, bindingDelay: delay, rotationDelay: rotationDelay }
pure def openingValid(p: Program, opening: Opening, by: str): bool =
  projectKeysValid(p, opening.identity, opening.feeRecipient, opening.delay, opening.rotationDelay, by)
pure def openedWith(opening: Opening, p: Program, by: str): Program =
  opened(opening.project, p, opening.network, opening.identity, opening.feeRecipient, opening.delay,
    opening.rotationDelay, opening.purpose, by)
pure def canInitialize(p: Program, opening: Opening, mint: MintFacts, by: str): bool =
  openingValid(p, opening, by) and admittedMint(mint)
pure def initialize(p: Program, opening: Opening, mint: MintFacts, by: str): Program =
  { ...openedWith(opening, p, by), native: false, mint: mint }
pure def canInitializeNative(p: Program, opening: Opening, rent: int, by: str): bool =
  openingValid(p, opening, by) and rent > 0
pure def initializeNative(p: Program, opening: Opening, rent: int, by: str): Program =
  { ...openedWith(opening, p, by), native: true, rent: rent }
```

### The earlier build's project grows to the current layout with new counters at zero

The 316-byte build had no accrued-fee or monthly-outstanding counters: it
sent fees out at once and had no monthly gate. Anyone may call
`migrate_project`, paying any extra rent, once the current build is
deployed; no other instruction reads the old layout. It accepts the 332-byte
pre-pledge layout the same way (next rule). The model creates the
earlier build's project with deposits only. The program also carries over
that build's obligations with their recorded fee, payout fees already sent
(counted in `payout_fees` but never accrued) and expired months that left
the outstanding count. The rules on fees accounted, paid totals, award fees
and monthly outstanding gross therefore cover projects created by the
current build and migrated projects without such history. Before a project
exists, no rotation is pending and monthly commitments are off with a zero
cap, since only a live project's owner proposes a rotation or sets the cap;
both delays are zero and the asset is not native SOL, since only opening a
project sets them. Once a project exists, no instruction closes it or
changes its owner, project ID, network, purpose, asset (native flag and
mint), rent reserve, fee recipient or either delay, and migration keeps them
too.

```quint
pure def canCreateLegacyProject(p: Program, project: str, identity: str, feeRecipient: str, amount: int, by: str): bool =
  p.build == LegacyBuild and p.layout == NoProject and by != "" and project != "" and identity != "" and feeRecipient != ""
    and identity != by and identity != feeRecipient and feeRecipient != by and amount >= 0
pure def createLegacyProject(p: Program, project: str, identity: str, feeRecipient: str, amount: int, by: str): Program =
  { ...p, layout: LegacyLayout, owner: by, project: project, network: "legacy", purpose: L::Ordinary,
    identityAuthority: identity, feeRecipient: feeRecipient, mint: { ...noMint, bytes: 82 },
    deposited: amount, vaultAmount: amount }
pure def canMigrateProject(p: Program): bool =
  p.build == CurrentBuild and (p.layout == LegacyLayout or p.layout == PrePledgeLayout)
pure def migrateProject(p: Program): Program = { ...p, layout: CurrentLayout, accruedFees: 0, monthlyOutstanding: 0 }
pure def alwaysProjectShape(p: Program): bool =
  (p.layout == NoProject implies p.owner == "" and p.deposited == 0 and p.vaultAmount == 0 and p.unsolicited == 0
    and p.awards.length() == 0 and p.months.length() == 0 and p.bindings.length() == 0
    and p.pendingIdentity == "" and not(p.monthlyEnabled) and p.monthlyCap == 0
    and p.bindingDelay == 0 and p.rotationDelay == 0 and not(p.native))
    and (p.layout == LegacyLayout implies p.awards.length() == 0 and p.months.length() == 0 and p.bindings.length() == 0
      and p.accruedFees == 0 and p.monthlyOutstanding == 0 and p.reserved == 0)
    and (p.layout != NoProject implies p.owner != "" and p.identityAuthority != "" and p.feeRecipient != ""
      and p.identityAuthority != p.owner and p.identityAuthority != p.feeRecipient and p.feeRecipient != p.owner
      and p.bindingDelay >= 0 and p.bindingDelay <= maxDelay and p.rotationDelay >= 0 and p.rotationDelay <= maxRotationDelay)
    and (p.native implies p.rent > 0)
pure def stepProjectFixed(before: Program, after: Program): bool = before.layout != NoProject implies
  after.layout != NoProject and after.owner == before.owner and after.project == before.project
    and after.network == before.network and after.purpose == before.purpose and after.native == before.native
    and after.mint == before.mint and after.rent == before.rent and after.feeRecipient == before.feeRecipient
    and after.bindingDelay == before.bindingDelay and after.rotationDelay == before.rotationDelay
pure def sometimesMigrated(p: Program): bool = p.layout == CurrentLayout and p.network == "legacy" and p.deposited > 0
```

### The pre-pledge build's 332-byte project grows to the current layout with no open pledges

The 332-byte build kept accrued fees and the monthly gate but had no
`pledged_open`. `migrate_project` also accepts a program-owned `Project` of
that size and reallocates it to the current 340 bytes, so the appended open
pledge total starts at zero (`PRE_PLEDGE_PROJECT_SIZE`); no other
instruction reads it. The program keeps that build's accrued fees and
outstanding monthly gross as they are. As for the 316-byte build, the model
creates that build's project with deposits only, so both are zero, here
under the network name `prePledge` so the two earlier layouts can be told
apart, and nothing holds a pledge before the project has the current layout.

```quint
pure def canCreatePrePledgeProject(p: Program, project: str, identity: str, feeRecipient: str, amount: int, by: str): bool =
  canCreateLegacyProject(p, project, identity, feeRecipient, amount, by)
pure def createPrePledgeProject(p: Program, project: str, identity: str, feeRecipient: str, amount: int, by: str): Program =
  { ...createLegacyProject(p, project, identity, feeRecipient, amount, by), layout: PrePledgeLayout, network: "prePledge" }
pure def alwaysPrePledgeShape(p: Program): bool =
  (p.layout == PrePledgeLayout implies p.awards.length() == 0 and p.months.length() == 0 and p.bindings.length() == 0
    and p.accruedFees == 0 and p.monthlyOutstanding == 0 and p.reserved == 0)
    and (p.layout != CurrentLayout implies p.pledged == 0 and p.pledges.length() == 0)
pure def sometimesPrePledgeMigrated(p: Program): bool = p.layout == CurrentLayout and p.network == "prePledge" and p.deposited > 0
```

## Story: Rotate the identity authority with the owner and the rotation authority

### The owner proposes, the rotation authority confirms and anyone executes after the delay

`propose_authority_rotation` names one nonzero replacement that is not the
current authority, the owner, the fee recipient or the rotation authority,
and is refused while another proposal is pending (`RotationPending`).
`confirm_authority_rotation` is signed by the Config's rotation authority,
once; `cancel_authority_rotation` lets the owner withdraw the proposal; and
`execute_authority_rotation` succeeds for anyone once confirmed and due. The
current authority has no instruction that blocks it, and bindings, keyed by
project and actor, survive it.

```quint
pure def live(p: Program): bool = p.build == CurrentBuild and p.layout == CurrentLayout
pure def canProposeAuthorityRotation(p: Program, successor: str, by: str): bool =
  live(p) and p.configured and by == p.owner and successor != "" and successor != p.identityAuthority
    and successor != p.owner and successor != p.feeRecipient and successor != p.rotationAuthority and p.pendingIdentity == ""
pure def proposeAuthorityRotation(p: Program, successor: str, by: str): Program =
  { ...p, pendingIdentity: successor, rotationEffectiveAt: p.now + p.rotationDelay, rotationConfirmed: false }
pure def canConfirmAuthorityRotation(p: Program, by: str): bool =
  live(p) and p.configured and by == p.rotationAuthority and p.pendingIdentity != "" and not(p.rotationConfirmed)
pure def confirmAuthorityRotation(p: Program, by: str): Program = { ...p, rotationConfirmed: true }
pure def canCancelAuthorityRotation(p: Program, by: str): bool = live(p) and by == p.owner and p.pendingIdentity != ""
pure def cancelAuthorityRotation(p: Program, by: str): Program =
  { ...p, pendingIdentity: "", rotationEffectiveAt: 0, rotationConfirmed: false }
pure def canExecuteAuthorityRotation(p: Program): bool =
  live(p) and p.pendingIdentity != "" and p.rotationConfirmed and p.now >= p.rotationEffectiveAt
pure def executeAuthorityRotation(p: Program): Program =
  { ...p, identityAuthority: p.pendingIdentity, pendingIdentity: "", rotationEffectiveAt: 0, rotationConfirmed: false }
pure def alwaysRotationSeparate(p: Program): bool =
  (p.pendingIdentity == "" implies not(p.rotationConfirmed) and p.rotationEffectiveAt == 0)
    and (p.pendingIdentity != "" implies p.pendingIdentity != p.identityAuthority and p.pendingIdentity != p.owner
      and p.pendingIdentity != p.feeRecipient and p.pendingIdentity != p.rotationAuthority and p.configured)
pure def stepAuthorityChanges(before: Program, via: str, after: Program): bool =
  (before.identityAuthority != after.identityAuthority implies (via == "executeAuthorityRotation" or via == "initialize"
    or via == "initializeNative" or via == "createLegacyProject" or via == "createPrePledgeProject"))
    and ((after.rotationConfirmed and not(before.rotationConfirmed)) implies via == "confirmAuthorityRotation")
    and (before.upgradeAuthority != after.upgradeAuthority implies via == "setUpgradeAuthority")
    and (before.build != after.build implies via == "upgradeProgram")
    and (before.configured implies after.configIdentity == before.configIdentity and after.configFee == before.configFee
      and after.rotationAuthority == before.rotationAuthority)
pure def sometimesRotated(p: Program): bool = p.layout == CurrentLayout and p.identityAuthority == "nextAttester"
```

## Story: Hold funds in one vault

### Anyone deposits the exact amount, and only credited deposits enter the free balance

`deposit` moves an admitted token from an admitted account the depositor
controls with `transfer_checked`; `deposit_native` first checks the
existing vault and its rent reserve. The free balance is computed as
deposits less paid principal, payout fees, gross withdrawals and reserves;
uncredited transfers into the vault give no free balance.

```quint
pure def free(p: Program): int = p.deposited - p.paid - p.payoutFees - p.withdrawnGross - p.reserved
pure def held(p: Program): int = p.reserved + p.accruedFees
pure def canDeposit(p: Program, amount: int, account: AccountFacts, transferOk: bool): bool =
  live(p) and not(p.native) and amount > 0 and admittedMint(p.mint) and admittedAccount(account, p.mint.kind) and transferOk
pure def deposit(p: Program, amount: int, account: AccountFacts, transferOk: bool): Program =
  { ...p, deposited: p.deposited + amount, vaultAmount: p.vaultAmount + amount }
pure def canDepositNative(p: Program, amount: int): bool = live(p) and p.native and amount > 0
pure def depositNative(p: Program, amount: int): Program =
  { ...p, deposited: p.deposited + amount, vaultAmount: p.vaultAmount + amount }
pure def canTransferIn(p: Program, amount: int): bool = p.layout != NoProject and amount > 0
pure def transferIn(p: Program, amount: int): Program =
  { ...p, vaultAmount: p.vaultAmount + amount, unsolicited: p.unsolicited + amount }
```

### The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve

The computed free balance never underflows. A native vault's spendable
amount is its lamports above the rent-exempt minimum, which no transfer
reaches. Accrued fees are payout and withdrawal fees not yet claimed, and
the owner received each withdrawal less its fee.

```quint
pure def alwaysVaultCovers(p: Program): bool = free(p) >= 0
  and p.vaultAmount == free(p) + p.reserved + p.accruedFees + p.unsolicited
pure def alwaysFeesAccounted(p: Program): bool = p.accruedFees + p.claimedFees == p.payoutFees + p.withdrawalFees
  and p.ownerRefunded + p.withdrawalFees == p.withdrawnGross
pure def alwaysNonnegative(p: Program): bool = p.reserved >= 0 and p.deposited >= 0 and p.paid >= 0 and p.payoutFees >= 0
  and p.withdrawnGross >= 0 and p.withdrawalFees >= 0 and p.accruedFees >= 0 and p.monthlyOutstanding >= 0
  and p.vaultAmount >= 0 and p.unsolicited >= 0 and p.claimedFees >= 0 and p.ownerRefunded >= 0 and p.monthlyCap >= 0
pure def sometimesUnsolicited(p: Program): bool = p.unsolicited > 0
```

## Story: Commit awards from free funds

### The owner commits an ordinary award with the 2% fee or a bounty award with the 75/25 split

`commit` is for an ordinary project and refuses while an admitted month has
uncommitted gross (`MonthlyOutstanding`) and when the gross exceeds the
unpledged free funds (`PledgedFunds`): an owner pays by hand only from
unpledged funds. Unlike the EVM vault, it does not refuse while the period
whose window is open has an open pledge. `commit_bounty` is for a bounty
project and needs a gross divisible by four. Both reserve the whole gross
from the free balance and the vault, refuse a zero actor or gross but not
a zero source digest, and create the source's origin and obligation accounts, so a source commits
once.

```quint
pure def recordable(p: Program, source: int, actor: int, gross: int): bool =
  gross > 0 and actor > 0 and not(L::hasSource(p.awards, source))
pure def fundable(p: Program, gross: int): bool = p.vaultAmount >= held(p) + gross and free(p) >= gross
pure def canCommit(p: Program, source: int, actor: int, gross: int, by: str): bool =
  live(p) and by == p.owner and p.purpose == L::Ordinary and p.monthlyOutstanding == 0
    and recordable(p, source, actor, gross) and fundable(p, gross) and gross <= unpledged(p)
pure def commit(p: Program, source: int, actor: int, gross: int, by: str): Program =
  { ...p, reserved: p.reserved + gross, awards: p.awards.append(L::newAward(source, actor, gross, L::awardFee(p.purpose, gross), p.now)) }
pure def canCommitBounty(p: Program, source: int, actor: int, gross: int, by: str): bool =
  live(p) and by == p.owner and p.purpose == L::Bounty and gross % 4 == 0
    and recordable(p, source, actor, gross) and fundable(p, gross)
pure def commitBounty(p: Program, source: int, actor: int, gross: int, by: str): Program =
  { ...p, reserved: p.reserved + gross, awards: p.awards.append(L::newAward(source, actor, gross, L::awardFee(p.purpose, gross), p.now)) }
```

### The owner commits a sponsored bounty award with the security fee charged on top

`commit_sponsored_bounty` is for a sponsored bounty project. It takes the
accepted award and reserves the award plus `M::securityFeeOnTop` of it from
the free balance and the vault as one obligation, so the researcher's
principal is the whole award. It refuses a zero actor or award as the other
commits do, and a sum above `u64` with `Arithmetic`. A sponsored bounty
project, like a bounty project, holds no pledges and no months.

```quint
pure def canCommitSponsoredBounty(p: Program, source: int, actor: int, award: int, by: str): bool =
  live(p) and by == p.owner and p.purpose == L::SponsoredBounty
    and recordable(p, source, actor, award) and fundable(p, L::sponsoredGross(award))
pure def commitSponsoredBounty(p: Program, source: int, actor: int, award: int, by: str): Program =
  val gross = L::sponsoredGross(award)
  { ...p, reserved: p.reserved + gross, awards: p.awards.append(L::newAward(source, actor, gross, M::securityFeeOnTop(award), p.now)) }
pure def sometimesSponsoredBountyPaid(p: Program): bool = p.purpose == L::SponsoredBounty and p.paid > 0
```

### Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards

Each source has at most one obligation. It has a positive actor, a gross its
purpose admits and that purpose's fee, or in a sponsored bounty project the
fee on top of its principal, and it was committed at a positive
block time no later than now. An obligation is paid exactly when it has a
positive paid version and a nonempty destination. An obligation is never
removed; its source, actor, gross, fee and commit time never change, and a
paid obligation never changes at all. Only the owner's `commit`,
`commit_bounty`, `commit_sponsored_bounty`, `withdraw` and `withdraw_native`, or an attested
`commit_monthly`, lower the free balance.

```quint
pure def alwaysReservedMatches(p: Program): bool =
  p.reserved == L::unpaidPrincipal(p.awards) + L::unpaidFees(p.awards) + p.monthlyOutstanding
pure def alwaysPaidMatches(p: Program): bool = p.paid == L::paidPrincipal(p.awards) and p.payoutFees == L::paidFees(p.awards)
pure def alwaysAwardsWellFormed(p: Program): bool = L::uniqueSources(p.awards) and p.awards.every(a =>
  a.actor > 0 and L::awardGrossAdmissible(p.purpose, a.gross)
    and L::awardFeeMatches(p.purpose, a.gross, a.fee) and a.committedAt > 0 and a.committedAt <= p.now
    and (a.paid == (a.paidVersion > 0)) and (a.paid implies a.paidTo != ""))
pure def stepAwardsRetained(before: Program, after: Program): bool = before.awards.every(a =>
  after.awards.some(b => b.source == a.source and b.actor == a.actor and b.gross == a.gross and b.fee == a.fee
    and b.committedAt == a.committedAt and (a.paid implies b == a)))
pure def stepFreeSpentByOwnerOrAttestation(before: Program, via: str, after: Program): bool =
  free(after) < free(before) implies (via == "commit" or via == "commitBounty" or via == "commitSponsoredBounty"
    or via == "commitMonthly"
    or via == "withdraw" or via == "withdrawNative")
```

## Story: Admit one funded monthly allocation per period within the owner's cap

### The owner sets the cap and turns monthly commitments on or off

`set_monthly_commitment` is for an ordinary project and refuses an enabled
zero cap. Turning commitments off stops only new admissions, and not of a
period whose open pledge the commit names.

```quint
pure def canSetMonthlyCommitment(p: Program, cap: int, on: bool, by: str): bool =
  live(p) and by == p.owner and p.purpose == L::Ordinary and cap >= 0 and not(on and cap == 0)
pure def setMonthlyCommitment(p: Program, cap: int, on: bool, by: str): Program = { ...p, monthlyCap: cap, monthlyEnabled: on }
```

### Anyone records a signed, fully funded allocation once per period inside its window

`commit_monthly` needs the identity authority's Ed25519 signature over the
program, project, period, root, total, freeze time and network. The period
must be open, the freeze time between the window's opening and now, the
total positive, within the cap and covered by the free balance and the
vault. The month account exists once per period, and its total joins the
reserve and the outstanding monthly gross. The caller may pass the period's
pledge account (`month_pledge`), which must then exist. Only an open pledge
the caller names counts: it lets the period commit with commitments off,
raises the period's cap to the pledge (`monthly_limit`: the monthly cap
while commitments are on, raised to the open pledge), and closes on
success. The total never takes free funds that another period's open
pledge holds (`PledgedFunds`). Unlike the EVM vault, a commit that does not
name the pledge counts the period's own open pledge as another's and leaves
it open, for `expire_pledge` to close at once. The month records the cap it
was admitted under. The model passes the period, root, total, freeze time,
leaves, signature and pledge account together as one commitment record.

```quint
pure val noSolMonth: SolMonth = { period: 0, root: "", committed: 0, total: 0, released: 0, frozenAt: 0, cap: 0,
  wholeReleased: false, leaves: List(), settled: List() }
pure def hasMonth(ms: List[SolMonth], period: int): bool = ms.some(m => m.period == period)
pure def monthFor(ms: List[SolMonth], period: int): SolMonth = ms.foldl(noSolMonth, (found, m) => if (m.period == period) m else found)
pure def withMonth(ms: List[SolMonth], m: SolMonth): List[SolMonth] = ms.listMap(x => if (x.period == m.period) m else x)
pure def sumUnsettled(ms: List[SolMonth]): int = ms.foldl(0, (t, m) => t + m.total - m.committed)
pure def namedPledge(p: Program, period: int, pledgeAccount: bool): Pledge =
  if (pledgeAccount) pledgeOf(p, period) else noPledge
pure def capFor(p: Program, period: int, pledgeAccount: bool): int =
  val cap = if (p.monthlyEnabled) p.monthlyCap else 0
  val x = namedPledge(p, period, pledgeAccount)
  if (x.open and x.amount > cap) x.amount else cap
pure def closeNamed(period: int, p: Program, pledgeAccount: bool): Program =
  if (pledgeAccount) closePledge(period, p) else p
pure def canCommitMonthly(p: Program, monthlyCommit: MonthlyCommit): bool =
  val period = monthlyCommit.period
  val total = monthlyCommit.total
  val frozenAt = monthlyCommit.frozenAt
  val pledgeAccount = monthlyCommit.pledgeAccount
  live(p) and p.purpose == L::Ordinary and (p.monthlyEnabled or namedPledge(p, period, pledgeAccount).open)
    and L::inWindow(period, p.now) and frozenAt >= L::opensAt(period) and frozenAt <= p.now
    and total > 0 and total <= capFor(p, period, pledgeAccount)
    and free(p) >= total and p.vaultAmount >= held(p) + total and total <= unpledged(closeNamed(period, p, pledgeAccount))
    and monthlyCommit.attested and not(hasMonth(p.months, period)) and (pledgeAccount implies p.pledges.some(x => x.period == period))
pure def commitMonthly(p: Program, monthlyCommit: MonthlyCommit): Program =
  val period = monthlyCommit.period
  val total = monthlyCommit.total
  val pledgeAccount = monthlyCommit.pledgeAccount
  val c = closeNamed(period, p, pledgeAccount)
  { ...c, reserved: c.reserved + total, monthlyOutstanding: c.monthlyOutstanding + total,
    months: c.months.append({ ...noSolMonth, period: period, root: monthlyCommit.root, total: total,
      frozenAt: monthlyCommit.frozenAt, cap: capFor(p, period, pledgeAccount), leaves: monthlyCommit.leaves }) }
```

### Anyone commits a proved leaf from its month's reserve

`commit_monthly_award` proves the leaf against the root and requires the
tree's total to equal the month's total, so a wrong-total allocation never
settles a leaf. The leaf must fit the unsettled gross, and its per-month
settlement marker, project-wide monthly-source marker, origin and
obligation must not exist. The gross moves from the month's reservation to
an obligation with the ordinary fee, without charging the free balance.

```quint
pure def leafProves(m: SolMonth, leaf: L::Leaf): bool = m.leaves.includes(leaf) and L::leafTotal(m.leaves) == m.total
pure def settleable(p: Program, period: int, leaf: L::Leaf): bool =
  val m = monthFor(p.months, period)
  live(p) and hasMonth(p.months, period) and leafProves(m, leaf) and m.committed + leaf.gross <= m.total
    and not(m.settled.includes(leaf.source))
pure def settledMonths(p: Program, period: int, leaf: L::Leaf, released: int): List[SolMonth] =
  val m = monthFor(p.months, period)
  withMonth(p.months, { ...m, committed: m.committed + leaf.gross, released: m.released + released,
    settled: m.settled.append(leaf.source) })
pure def canCommitMonthlyAward(p: Program, period: int, leaf: L::Leaf): bool =
  settleable(p, period, leaf) and not(p.monthlySources.includes(leaf.source))
    and recordable(p, leaf.source, leaf.actor, leaf.gross) and p.vaultAmount >= held(p)
pure def commitMonthlyAward(p: Program, period: int, leaf: L::Leaf): Program =
  { ...p, months: settledMonths(p, period, leaf, 0), monthlyOutstanding: p.monthlyOutstanding - leaf.gross,
    monthlySources: p.monthlySources.append(leaf.source),
    awards: p.awards.append(L::newAward(leaf.source, leaf.actor, leaf.gross, M::ordinaryFee(leaf.gross), p.now)) }
pure def sometimesLeafCommitted(p: Program): bool = p.months.some(m => m.committed > m.released)
```

### Anyone returns a leaf that can never commit, and never a selective refund

`release_monthly_award` releases a positive leaf whose actor is zero, or
whose source already has an obligation that pays the same actor at least
this gross and principal, or was committed before the allocation froze. A
smaller or redirected award after the freeze leaves the gross reserved. The
shared settlement marker lets each source of a month settle once.

```quint
pure def neverCommits(p: Program, m: SolMonth, leaf: L::Leaf): bool =
  val a = L::awardFor(p.awards, leaf.source)
  leaf.actor == 0 or (L::hasSource(p.awards, leaf.source) and ((a.actor == leaf.actor and a.gross >= leaf.gross
    and a.gross - a.fee >= leaf.gross - M::ordinaryFee(leaf.gross)) or a.committedAt < m.frozenAt))
pure def canReleaseMonthlyAward(p: Program, period: int, leaf: L::Leaf): bool =
  leaf.gross > 0 and settleable(p, period, leaf) and neverCommits(p, monthFor(p.months, period), leaf)
pure def releaseMonthlyAward(p: Program, period: int, leaf: L::Leaf): Program =
  { ...p, months: settledMonths(p, period, leaf, leaf.gross), reserved: p.reserved - leaf.gross,
    monthlyOutstanding: p.monthlyOutstanding - leaf.gross }
pure def sometimesAwardReleased(p: Program): bool = p.months.some(m => m.released > 0 and not(m.wholeReleased))
```

### The owner releases the whole untouched reserve of a wrong-total month once, with the attester's signature

`release_monthly_reserve` needs the identity authority's signature over the
month's root, total, unsettled and released gross. It refuses unless nothing
of the month has settled or been released and the released amount is the
whole unsettled total, so a later per-leaf release can never return the
same gross twice. The month stays recorded.

```quint
pure def canReleaseMonthlyReserve(p: Program, period: int, expectedUnsettled: int, releasedAmount: int, attested: bool, by: str): bool =
  val m = monthFor(p.months, period)
  live(p) and by == p.owner and hasMonth(p.months, period) and m.total - m.committed == expectedUnsettled
    and m.committed == 0 and m.released == 0 and expectedUnsettled == m.total
    and releasedAmount > 0 and releasedAmount == expectedUnsettled and attested
pure def releaseMonthlyReserve(p: Program, period: int, expectedUnsettled: int, releasedAmount: int, attested: bool, by: str): Program =
  val m = monthFor(p.months, period)
  { ...p, reserved: p.reserved - releasedAmount, monthlyOutstanding: p.monthlyOutstanding - releasedAmount,
    months: withMonth(p.months, { ...m, committed: m.total, released: m.total, wholeReleased: true }) }
pure def sometimesWholeReserveReleased(p: Program): bool = p.months.some(m => m.wholeReleased)
```

### Each period has one month within the cap at admission, and outstanding gross is the sum of unsettled totals

A wholly released month settled no leaf; every settled source is a leaf of
its month and settles once. Each settled leaf moved a positive gross, so a
month has settled no more leaves than its committed gross. Only an ordinary
project holds months.

```quint
pure def alwaysMonthsWellFormed(p: Program): bool = p.months.every(m =>
  p.months.select(o => o.period == m.period).length() == 1 and L::validPeriod(m.period)
    and m.total > 0 and m.total <= m.cap and m.committed >= 0 and m.committed <= m.total
    and m.released >= 0 and m.released <= m.committed and m.frozenAt > 0 and m.settled.length() <= m.committed
    and (m.wholeReleased implies m.released == m.total and m.committed == m.total and m.settled.length() == 0)
    and m.settled.every(s => m.settled.select(o => o == s).length() == 1 and m.leaves.some(l => l.source == s)))
pure def alwaysOutstandingMatchesMonths(p: Program): bool = p.monthlyOutstanding == sumUnsettled(p.months)
pure def alwaysBountyHasNoMonthly(p: Program): bool = p.purpose != L::Ordinary implies
  p.months.length() == 0 and not(p.monthlyEnabled) and p.monthlyCap == 0
pure def stepMonthsRetained(before: Program, after: Program): bool = before.months.every(m =>
  after.months.some(o => o.period == m.period and o.root == m.root and o.total == m.total and o.frozenAt == m.frozenAt
    and o.leaves == m.leaves and o.committed >= m.committed and o.released >= m.released
    and m.settled.every(s => o.settled.includes(s))))
```

## Story: Pledge free funds to future months irrevocably

> As a project owner, I want to lock free funds to the coming months, so
> that each pledged month is paid even if I turn monthly commitments off.

### The owner pledges free funds to one period from the current one to eleven months ahead, raising and never lowering

`pledge_month` is signed by the owner of an ordinary project of the current
layout (a bounty or sponsored bounty project: `WrongPurpose`) and creates the period's
`MonthPledge` account when it does not exist. It refuses a zero amount (`InvalidAmount`), an invalid period
(`InvalidPeriod`), a period before the current UTC month or twelve or more
months after it (`MAX_PLEDGE_PERIODS_AHEAD` is 12) and a period whose
existing pledge has closed (`PledgePeriodClosed`), and an amount below the
open pledge (`PledgeTooLow`). An equal amount changes nothing; a higher one
must leave every open pledge within the free balance
(`InsufficientFreeBalance`). A period that can be pledged has not ended, so
its window has not opened and it has no month. Unlike the EVM vault's
`pledgeMonths`, one call pledges one period; clients batch several periods
in one transaction. Funds do not move. On 1 November 2026 the periods from
November 2026 through October 2027 can be pledged, as the program's unit
test `pledges_reach_eleven_months_ahead` checks.

```quint
pure val noPledge: Pledge = { period: 0, amount: 0, open: false }
pure def pledgeOf(p: Program, period: int): Pledge = p.pledges.foldl(noPledge, (found, x) => if (x.period == period) x else found)
pure def unpledged(p: Program): int = free(p) - p.pledged
pure def openPledged(ps: List[Pledge]): int = ps.foldl(0, (t, x) => if (x.open) t + x.amount else t)
pure def pledgeable(p: Program, period: int, now: int): bool =
  L::validPeriod(period) and L::monthStart(L::nextPeriod(period)) > now
    and L::monthStart(L::nextPeriod(period - 100)) <= now and not(hasMonth(p.months, period))
pure def raisedBy(p: Program, period: int, amount: int): int =
  if (pledgeOf(p, period).open) amount - pledgeOf(p, period).amount else amount
pure def canPledgeMonth(p: Program, period: int, amount: int, by: str): bool =
  live(p) and by == p.owner and p.purpose == L::Ordinary and amount > 0 and pledgeable(p, period, p.now)
    and (p.pledges.some(x => x.period == period) implies pledgeOf(p, period).open)
    and (not(pledgeOf(p, period).open) or pledgeOf(p, period).amount <= amount)
    and (raisedBy(p, period, amount) == 0 or p.pledged + raisedBy(p, period, amount) <= free(p))
pure def pledgeMonth(p: Program, period: int, amount: int, by: str): Program =
  if (raisedBy(p, period, amount) == 0) p
  else { ...p, pledged: p.pledged + raisedBy(p, period, amount),
    pledges: p.pledges.select(x => x.period != period).append({ period: period, amount: amount, open: true }) }
pure def lawElevenMonthsAhead(now: int): bool = now == 1793491200 implies
  pledgeable(initial, 202611, now) and pledgeable(initial, 202710, now) and not(pledgeable(initial, 202711, now))
    and not(pledgeable(initial, 202610, now)) and not(pledgeable(initial, 202613, now))
pure val weight_pledgeMonth = 25
```

### Anyone closes an open pledge once its period is committed or the period's window has closed

`expire_pledge` refuses a pledge that is not open (`PledgeNotLapsed`). When
the period's month account exists, because a commit did not name the
pledge, it closes at once as reserved; otherwise only from the window's
close, at 00:00 UTC on the 4th of the second month after the period, as on
the EVM vault. The amount stays as a record and returns to the owner's
unpledged free funds.

```quint
pure def closePledge(period: int, p: Program): Program =
  val x = pledgeOf(p, period)
  if (x.open) { ...p, pledged: p.pledged - x.amount,
    pledges: p.pledges.listMap(y => if (y.period == period) { ...y, open: false } else y) } else p
pure def canExpirePledge(p: Program, period: int): bool =
  live(p) and pledgeOf(p, period).open and (hasMonth(p.months, period) or p.now >= L::closesAt(period))
pure def expirePledge(p: Program, period: int): Program = closePledge(period, p)
pure val weight_expirePledge = 15
```

### The owner deletes a closed pledge account for its rent, and its ended period is never pledged again

`close_month_pledge` is signed by the owner and refuses an open pledge
(`PledgeOpen`). A closed pledge's period has ended, so `pledge_month` can
never create its account again. The EVM vault has no such deletion.

```quint
pure def canCloseMonthPledge(p: Program, period: int, by: str): bool =
  live(p) and by == p.owner and p.pledges.some(x => x.period == period) and not(pledgeOf(p, period).open)
pure def closeMonthPledge(p: Program, period: int, by: str): Program =
  { ...p, pledges: p.pledges.select(x => x.period != period) }
pure val weight_closeMonthPledge = 10
```

### Open pledges never exceed the free balance, and a closed pledge's period was committed or its window closed

`pledged_open` is the sum of the open pledges, and pledges, withdrawals,
hand commits and `commit_monthly` keep the free balance at or above it.
Each period has at most one pledge, of a valid period and a positive
amount. `commit_bounty` and `commit_sponsored_bounty` have no pledge check, and no bounty project of either kind holds
pledges. A closed pledge's period was committed or its window has closed,
and every committed period has ended. Unlike the EVM vault, an open
pledge's period may already have a month, until `expire_pledge` closes it.

```quint
pure def alwaysPledgesCovered(p: Program): bool =
  p.pledged == openPledged(p.pledges) and p.pledged <= free(p)
    and p.pledges.every(x => x.amount > 0 and p.pledges.select(o => o.period == x.period).length() == 1)
pure def alwaysClosedPledgeEnded(p: Program): bool =
  p.pledges.every(x => L::validPeriod(x.period) and (x.open or hasMonth(p.months, x.period) or p.now >= L::closesAt(x.period)))
    and p.months.every(m => p.now >= L::monthStart(L::nextPeriod(m.period)))
    and (p.pledges.length() > 0 implies p.purpose == L::Ordinary)
pure def sometimesPledgeOpen(p: Program): bool = p.pledges.some(x => x.open)
pure def sometimesPledgeAdmittedWhileOff(p: Program): bool =
  not(p.monthlyEnabled) and p.months.some(m => p.pledges.some(x => x.period == m.period and not(x.open)))
pure def sometimesPledgeExpired(p: Program): bool = p.pledges.some(x => not(x.open) and not(hasMonth(p.months, x.period)))
pure def sometimesPledgeOpenAfterAdmission(p: Program): bool = p.pledges.some(x => x.open and hasMonth(p.months, x.period))
```

### A pledge's open amount never falls, and only a commit, a lapse or the owner's deletion ends it

An open pledge stays open at the same or a higher amount until
`commit_monthly` names it or `expire_pledge` closes it, as on the EVM vault.
A closed pledge keeps its amount until the owner deletes its account.

```quint
pure def stepPledgeIrrevocable(before: Program, via: str, after: Program): bool = before.pledges.every(x => x.open implies
  (pledgeOf(after, x.period).open and pledgeOf(after, x.period).amount >= x.amount)
    or via == "commitMonthly" or via == "expirePledge")
pure def stepPledgeRecordKept(before: Program, via: str, after: Program): bool = before.pledges.every(x =>
  if (x.open) pledgeOf(after, x.period).open or pledgeOf(after, x.period) == { ...x, open: false }
  else pledgeOf(after, x.period) == x or (via == "closeMonthPledge" and not(after.pledges.some(y => y.period == x.period))))
```

## Story: Bind each actor's wallet with the attester and the wallet

### The identity authority and the destination both sign a binding for the project's network

`bind_wallet` needs the project's identity authority and the destination
as transaction signers. Both binding paths refuse a zero actor, a destination equal to the authority,
the project or the vault, a zero claim, an expired submission, another
network and a stale predecessor. The new version is the only one that can
pay; earlier payment and veto counts stay with the actor. The model passes
the actor, network, expected version, claim, expiry, destination and the
wallet's signature together as one binding request, beside the signer.
For a direct binding, `walletSigned` means the destination co-signed this
transaction. For an automatic binding, it means the wallet signed the
exact chain-wide authorization verified by the program.

```quint
pure val noSolBinding: SolBinding = { actor: 0, network: "", authority: "", destination: "", claim: 0, version: 0,
  boundAt: 0, walletSigned: false, paidVersion: 0, vetoes: 0 }
pure def hasBinding(bs: List[SolBinding], actor: int): bool = bs.some(b => b.actor == actor)
pure def bindingFor(bs: List[SolBinding], actor: int): SolBinding =
  bs.foldl(noSolBinding, (found, b) => if (b.actor == actor) b else found)
pure def withBinding(bs: List[SolBinding], b: SolBinding): List[SolBinding] =
  if (hasBinding(bs, b.actor)) bs.listMap(x => if (x.actor == b.actor) b else x) else bs.append(b)
pure def canBindWallet(p: Program, bindingRequest: BindingRequest, by: str): bool =
  val r = bindingRequest
  live(p) and by == p.identityAuthority and r.walletSigned and r.actor > 0 and r.destination != ""
    and r.destination != by and r.destination != "project" and r.destination != "vault" and r.claim != 0
    and p.now < r.expiresAt and r.network == p.network and bindingFor(p.bindings, r.actor).version == r.expectedVersion
    and (not(r.automatic) or (p.purpose == L::Ordinary and r.claim != bindingFor(p.bindings, r.actor).claim
      and not(p.walletProofs.some(proof => proof.actor == r.actor and proof.claim == r.claim))))
pure def bindWallet(p: Program, bindingRequest: BindingRequest, by: str): Program =
  val r = bindingRequest
  val old = bindingFor(p.bindings, r.actor)
  { ...p, walletProofs: if (r.automatic) p.walletProofs.append({ actor: r.actor, claim: r.claim }) else p.walletProofs,
    bindings: withBinding(p.bindings, { ...old, actor: r.actor, network: r.network, authority: by,
    destination: r.destination, claim: r.claim, version: r.expectedVersion + 1, boundAt: p.now, walletSigned: true }) }
pure def stepNewBindingAttested(before: Program, after: Program): bool = after.bindings.every(b =>
  before.bindings.some(o => o.actor == b.actor and o.version == b.version)
    or (b.authority == before.identityAuthority and b.walletSigned))
```

### One Solana payout authorization binds once per ordinary project and claim

`bind_authorized_wallet` lets the current identity authority submit a fresh,
project-specific binding using an existing Slop automatic contributor payout
signature. The preceding native Ed25519 instruction must verify exactly one
signature by the destination over the registry's complete UTF-8 message.
That message names slop.cash, the decimal GitHub actor, Solana, the base58
wallet, the claim UUID, lowercase claim digest, challenge UUID and original
UTC expiry. The attester checks that the registry consumed the challenge
before expiry and that the claim is still effective. The signed challenge
expiry limits registration. The separate transaction deadline limits binding.

Only ordinary projects accept this proof. Success creates a permanent
`wallet-proof` receipt keyed by project, actor and claim digest. A veto or
replacement never reopens the receipt. A claim already bound by either path
cannot renew its own version with the saved signature. Another project may
use the same authorization independently. A fresh co-signed transaction
remains available under the direct binding rules.

```quint
pure def lawUsedWalletProofRefused(p: Program, bindingRequest: BindingRequest, by: str): bool =
  (bindingRequest.automatic and (p.purpose != L::Ordinary or
    p.walletProofs.some(proof => proof.actor == bindingRequest.actor and proof.claim == bindingRequest.claim)))
    implies not(canBindWallet(p, bindingRequest, by))
pure def sometimesBoundFromRegistry(p: Program): bool = p.walletProofs.length() > 0
```

### The owner vetoes the latest unpaid binding version once, inside a review window and within the cap

`veto_binding` creates the veto account for the actor and version, so a
version is vetoed once. It needs the latest version, not the one last paid,
and an open binding review period or the commit period of a named unpaid
award to that actor. Without a confirmed pending rotation the owner vetoes
at most three times between payments.

```quint
pure def vetoed(p: Program, actor: int, version: int): bool = p.vetoes.some(v => v.actor == actor and v.version == version)
pure def canVetoBinding(p: Program, actor: int, version: int, obligation: int, by: str): bool =
  val b = bindingFor(p.bindings, actor)
  val a = L::awardFor(p.awards, obligation)
  live(p) and by == p.owner and hasBinding(p.bindings, actor) and b.version == version and version > 0
    and version != b.paidVersion and not(vetoed(p, actor, version))
    and (obligation == 0 or (L::hasSource(p.awards, obligation) and a.actor == actor and not(a.paid)))
    and (p.now < b.boundAt + p.bindingDelay or (obligation != 0 and p.now < a.committedAt + p.bindingDelay))
    and L::cancelAllowed(b.vetoes, p.pendingIdentity != "" and p.rotationConfirmed)
pure def vetoBinding(p: Program, actor: int, version: int, obligation: int, by: str): Program =
  val b = bindingFor(p.bindings, actor)
  { ...p, vetoes: p.vetoes.append({ actor: actor, version: version }),
    bindings: withBinding(p.bindings, { ...b, vetoes: L::cancelsAfter(b.vetoes, p.pendingIdentity != "" and p.rotationConfirmed) }) }
pure def alwaysBindingsWellFormed(p: Program): bool = p.bindings.every(b =>
  p.bindings.select(o => o.actor == b.actor).length() == 1 and b.actor > 0 and b.version > 0 and b.network == p.network
    and b.destination != "" and b.destination != "project" and b.destination != "vault" and b.destination != b.authority
    and b.claim != 0 and b.walletSigned and b.authority != "" and b.paidVersion >= 0 and b.paidVersion <= b.version
    and b.vetoes >= 0 and b.vetoes <= L::maxCancels and b.boundAt > 0 and b.boundAt <= p.now)
  and p.vetoes.every(v => hasBinding(p.bindings, v.actor) and v.version > 0 and v.version <= bindingFor(p.bindings, v.actor).version
    and p.vetoes.select(o => o == v).length() == 1)
pure def sometimesVetoed(p: Program): bool = p.vetoes.length() > 0
```

## Story: Pay, refund and claim fees exactly

### Anyone pays a matured obligation to its actor's latest unvetoed binding

`pay` and `pay_native` refuse a paid obligation, one inside its commit
delay, an actor without a binding, a vetoed version and a stale expected
version. A token payment goes to the binding destination's associated
account of the project's mint and program; a native payment goes to the
destination itself. The fee stays in the vault as accrued fees. The model
passes a token payment's obligation, expected version, destination and
destination account, and whether the transfer succeeds, together as one
payment request.

```quint
pure def payable(p: Program, source: int, expectedVersion: int, destination: str): bool =
  val a = L::awardFor(p.awards, source)
  val b = bindingFor(p.bindings, a.actor)
  live(p) and L::hasSource(p.awards, source) and not(a.paid) and p.now >= a.committedAt + p.bindingDelay
    and hasBinding(p.bindings, a.actor) and b.network == p.network and b.version > 0
    and not(vetoed(p, a.actor, b.version)) and b.version == expectedVersion and destination == b.destination
pure def paidOut(source: int, p: Program): Program =
  val a = L::awardFor(p.awards, source)
  val b = bindingFor(p.bindings, a.actor)
  { ...p, awards: L::markPaid(p.awards, source, b.destination, b.version),
    bindings: withBinding(p.bindings, { ...b, paidVersion: b.version, vetoes: 0 }),
    reserved: p.reserved - a.gross, paid: p.paid + a.gross - a.fee, payoutFees: p.payoutFees + a.fee,
    accruedFees: p.accruedFees + a.fee, vaultAmount: p.vaultAmount - (a.gross - a.fee) }
pure def canPay(p: Program, payRequest: PayRequest): bool =
  val r = payRequest
  val a = L::awardFor(p.awards, r.source)
  payable(p, r.source, r.expectedVersion, r.destination) and not(p.native) and admittedMint(p.mint)
    and admittedAccount(r.account, p.mint.kind) and (r.transferOk or a.gross - a.fee == 0)
pure def pay(p: Program, payRequest: PayRequest): Program = paidOut(payRequest.source, p)
pure def canPayNative(p: Program, source: int, expectedVersion: int, destination: str): bool =
  payable(p, source, expectedVersion, destination) and p.native
pure def payNative(p: Program, source: int, expectedVersion: int, destination: str): Program = paidOut(source, p)
pure def paidThroughBinding(p: Program, a: L::Award): bool =
  val b = bindingFor(p.bindings, a.actor)
  b.version == a.paidVersion and b.destination == a.paidTo and not(vetoed(p, a.actor, b.version))
pure def stepPaidToLiveBinding(before: Program, after: Program): bool = after.awards.every(a =>
  not(a.paid) or L::awardFor(before.awards, a.source).paid or paidThroughBinding(before, a))
pure def sometimesTokenPaid(p: Program): bool = not(p.native) and p.paid > 0
pure def sometimesNativePaid(p: Program): bool = p.native and p.paid > 0
pure def sometimesBountyPaid(p: Program): bool = p.purpose == L::Bounty and p.paid > 0
```

### The owner withdraws free funds to its own account less the 2% fee

`withdraw` sends to a token account the owner controls and `withdraw_native`
to the owner's key. Both refuse a zero gross and a gross that the free
balance or the vault above its holdings cannot cover, and one that exceeds
the unpledged free funds (`PledgedFunds`). The fee stays in the
vault as accrued fees. In an ordinary project from January 2027 the fee is
the raised [project pool fee](../settlement/money.md) of the block's UTC
month, `ceil(gross / 10)`, as is the fee of an owner's hand award, and a
monthly award pays the fee of its period (`pool_fee`; operator decision,
14 December 2026). The model states the rate of months before 2027.

```quint
pure def refundable(p: Program, gross: int, transferOk: bool): bool = live(p) and gross > 0
  and p.vaultAmount >= held(p) + gross and free(p) >= gross and gross <= unpledged(p)
  and (transferOk or gross - M::ordinaryFee(gross) == 0)
pure def refunded(gross: int, p: Program): Program =
  val fee = M::ordinaryFee(gross)
  { ...p, withdrawnGross: p.withdrawnGross + gross, withdrawalFees: p.withdrawalFees + fee, accruedFees: p.accruedFees + fee,
    vaultAmount: p.vaultAmount - (gross - fee), ownerRefunded: p.ownerRefunded + gross - fee }
pure def canWithdraw(p: Program, gross: int, account: AccountFacts, transferOk: bool, by: str): bool =
  by == p.owner and not(p.native) and refundable(p, gross, transferOk) and admittedMint(p.mint) and admittedAccount(account, p.mint.kind)
pure def withdraw(p: Program, gross: int, account: AccountFacts, transferOk: bool, by: str): Program = refunded(gross, p)
pure def canWithdrawNative(p: Program, gross: int, by: str): bool = by == p.owner and p.native and refundable(p, gross, true)
pure def withdrawNative(p: Program, gross: int, by: str): Program = refunded(gross, p)
pure def sometimesWithdrawn(p: Program): bool = p.withdrawnGross > 0
```

### Anyone moves all accrued fees to the fee recipient

`claim_fees` sends to an admitted token account the fee recipient owns and
`claim_fees_native` to the fee recipient's key; both refuse when nothing
has accrued. Only these instructions depend on the fee recipient.

```quint
pure def feesClaimed(amount: int, p: Program): Program =
  { ...p, claimedFees: p.claimedFees + amount, vaultAmount: p.vaultAmount - amount, accruedFees: 0 }
pure def canClaimFees(p: Program, account: AccountFacts, transferOk: bool): bool =
  live(p) and not(p.native) and p.accruedFees > 0 and admittedMint(p.mint) and admittedAccount(account, p.mint.kind) and transferOk
pure def claimFees(p: Program, account: AccountFacts, transferOk: bool): Program = feesClaimed(p.accruedFees, p)
pure def canClaimFeesNative(p: Program): bool = live(p) and p.native and p.accruedFees > 0
pure def claimFeesNative(p: Program): Program = feesClaimed(p.accruedFees, p)
pure def sometimesFeesClaimed(p: Program): bool = p.claimedFees > 0
```

### Simulation samples cover admitted and refused assets, windows, allocations and signers

These sets bound simulation only.

Discovered by simulation: the simulator tries every combination of an
event's sample values before it treats the event as refused, and it tries
the one-time project instructions in every later state, so seven separate
opening parameters (7,680 combinations for `initialize`) made most of the
invariant simulation the refusal of an already opened project. The opening
records instead pair each valid Config key pair with each purpose, once with
no delays and once with a binding delay, half of the delayed ones also with
a rotation delay. The refused pair with equal keys appears twice: once
ordinary with no delays, and once as a bounty with both delays. A sponsored
bounty opens with the first valid pair only, once with no delays and once
with both. The all-zero
project ID and the other network appear among them. Discovered by simulation: the attested monthly
commitment, the token payment and the wallet binding, each refused in most
states and each tried over about a thousand or more value combinations, at
weights 25, 30 and 25 took most of the remaining simulation. Discovered by
simulation: the simulator tries every value combination of a refused event
for each of its weight's entries, and with the signer among the
combinations even where the event ignores it, the commitment, the token payment and the wallet binding each
still cost about three times as much per refusal as any other event, the
one-time `initialize` about one and a half; at about 230 seconds of
evaluator time per 2,500 traces the invariant simulation outlasted its hour
on the loaded machine. The commitment, the token payment and the wallet
binding then weighed 6, 8 and 6, both openings 5, the native payment 15 and
the reserve release 12; an enabled event is still chosen in proportion to
its weight among the enabled ones, and every goal is still reached.
Discovered by simulation: even at those weights the three events' 960 to
1,080 combinations each (with the signer) kept the invariant simulation
near its hour on the loaded machine. The commitment, binding and payment
records pair their values instead. The commitments hold every total, leaf
list and pledge account choice for November 2026 at the freeze time its
window admits (the window's opening, since the window closes before the
freeze time 1799020800 can be at or before the clock); for December 2026,
at the freeze time its window admits, each leaf list with both totals and
both pledge account choices, and every pairing of total and pledge account
choice;
and each refusal once or twice (no signature at an admitted freeze time, a
freeze time before the window opens, a freeze time after the clock, a later
or invalid period). Each actor, network and expected version is bound
with a wallet or the attester as destination, and every actor and network
to a wallet at version 0 (actor 2's only version-0 Solana record named the
attester as destination, which the guard refuses when the attester signs,
so actor 2 was never bound there at version 0), and each refusal (expired,
zero claim, the vault as destination, no wallet signature) on both actors
and networks; each obligation source to a wallet through a classic and a
Token-2022 account, some to the attester, and each refusal (stale version,
wrong destination, uninitialized or extended account, failed transfer).
Discovered by simulation: since a refused event's combinations are tried
once for each of its weight's entries, every weight was then scaled down,
most to a fifth, to keep the invariant simulation within the CI job's time
limit. The commitment, the token payment and the wallet binding now weigh 2
each, both openings 1, the native payment and the reserve release 3 each,
the program upgrade and the Config 4 each, both deposits 5, the ordinary
commit 4, the bounty and sponsored bounty commits 3 each, the monthly award commit and release 6 each,
the veto 3 and the clock 2.

```quint
pure val byValues = Set("owner", "upgrader", "attester", "rotator", "other")
pure val successorValues = Set("nextAttester", "owner", "rotator", "")
pure val identityValues = Set("attester", "fees")
pure val feeRecipientValues = Set("fees", "owner")
pure val rotationValues = Set("rotator", "attester")
pure val projectValues = Set("slop", "")
pure val networkValues = Set("solana", "other")
pure val delayValues = Set(0, 1)
pure val rotationDelayValues = Set(0, 1)
pure val openingValues = Set(
  { project: "slop", network: "solana", identity: "attester", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::Ordinary },
  { project: "", network: "solana", identity: "attester", feeRecipient: "fees", delay: 1, rotationDelay: 1, purpose: L::Ordinary },
  { project: "slop", network: "solana", identity: "attester", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::Bounty },
  { project: "", network: "solana", identity: "attester", feeRecipient: "fees", delay: 1, rotationDelay: 0, purpose: L::Bounty },
  { project: "slop", network: "other", identity: "attester", feeRecipient: "owner", delay: 0, rotationDelay: 0, purpose: L::Ordinary },
  { project: "", network: "other", identity: "attester", feeRecipient: "owner", delay: 1, rotationDelay: 0, purpose: L::Ordinary },
  { project: "", network: "other", identity: "attester", feeRecipient: "owner", delay: 0, rotationDelay: 0, purpose: L::Bounty },
  { project: "slop", network: "other", identity: "attester", feeRecipient: "owner", delay: 1, rotationDelay: 1, purpose: L::Bounty },
  { project: "slop", network: "solana", identity: "fees", feeRecipient: "owner", delay: 0, rotationDelay: 0, purpose: L::Ordinary },
  { project: "", network: "solana", identity: "fees", feeRecipient: "owner", delay: 1, rotationDelay: 1, purpose: L::Ordinary },
  { project: "slop", network: "solana", identity: "fees", feeRecipient: "owner", delay: 0, rotationDelay: 0, purpose: L::Bounty },
  { project: "", network: "solana", identity: "fees", feeRecipient: "owner", delay: 1, rotationDelay: 0, purpose: L::Bounty },
  { project: "slop", network: "solana", identity: "fees", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::Ordinary },
  { project: "", network: "other", identity: "fees", feeRecipient: "fees", delay: 1, rotationDelay: 1, purpose: L::Bounty },
  { project: "slop", network: "solana", identity: "attester", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::SponsoredBounty },
  { project: "", network: "solana", identity: "attester", feeRecipient: "fees", delay: 1, rotationDelay: 1, purpose: L::SponsoredBounty })
pure val rentValues = Set(890880)
pure val mintValues = Set(
  { kind: ClassicSpl, bytes: 82, mintAuthority: true, freezeAuthority: true, extensions: List(),
    pointerAuthority: false, updateAuthority: false, selfHosted: true },
  { kind: Token2022, bytes: 300, mintAuthority: false, freezeAuthority: false, extensions: List("MetadataPointer", "TokenMetadata"),
    pointerAuthority: false, updateAuthority: false, selfHosted: true },
  { kind: Token2022, bytes: 300, mintAuthority: true, freezeAuthority: false, extensions: List("MetadataPointer", "TokenMetadata"),
    pointerAuthority: false, updateAuthority: false, selfHosted: true },
  { kind: Token2022, bytes: 300, mintAuthority: false, freezeAuthority: false, extensions: List("TransferHook"),
    pointerAuthority: false, updateAuthority: false, selfHosted: true },
  { kind: Token2022, bytes: 1025, mintAuthority: false, freezeAuthority: false, extensions: List(),
    pointerAuthority: false, updateAuthority: false, selfHosted: true },
  { kind: OtherProgram, bytes: 82, mintAuthority: false, freezeAuthority: false, extensions: List(),
    pointerAuthority: false, updateAuthority: false, selfHosted: true })
pure val accountValues = Set(
  { kind: ClassicSpl, initialized: true, extensions: List() },
  { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") },
  { kind: Token2022, initialized: false, extensions: List() },
  { kind: Token2022, initialized: true, extensions: List("MemoTransfer") })
pure val amountValues = Set(54, 100)
pure val sourceValues = Set(0, 1, 2, 10)
pure val actorValues = Set(1, 2)
pure val grossValues = Set(0, 4, 50, 51)
pure val capValues = Set(0, 54, 100)
pure val periodValues = Set(202611, 202612, 202613)
pure val leafValues = Set({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 },
  { actor: 1, gross: 50, source: 1 }, { actor: 0, gross: 54, source: 12 })
pure val monthlyCommitValues = Set(
  { period: 202611, root: "r", total: 54, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: false },
  { period: 202611, root: "r", total: 54, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: true },
  { period: 202611, root: "r", total: 54, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 1 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: false },
  { period: 202611, root: "r", total: 54, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 1 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: true },
  { period: 202611, root: "r", total: 54, frozenAt: 1796342400, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: false },
  { period: 202611, root: "r", total: 54, frozenAt: 1796342400, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: true },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: false },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: true },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 1 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: false },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 1 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: true },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342400, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: false },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342400, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: true },
  { period: 202611, root: "r", total: 54, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: false, pledgeAccount: false },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342400, leaves: List({ actor: 1, gross: 50, source: 1 }, { actor: 2, gross: 4, source: 11 }),
    attested: false, pledgeAccount: true },
  { period: 202611, root: "r", total: 60, frozenAt: 1796342399, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: true },
  { period: 202611, root: "r", total: 54, frozenAt: 1799020800, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: false },
  { period: 202612, root: "r", total: 54, frozenAt: 1799020800, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: false },
  { period: 202612, root: "r", total: 60, frozenAt: 1799020800, leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: true },
  { period: 202612, root: "r", total: 54, frozenAt: 1799020800, leaves: List({ actor: 1, gross: 50, source: 1 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: true },
  { period: 202612, root: "r", total: 60, frozenAt: 1799020800, leaves: List({ actor: 1, gross: 50, source: 1 }, { actor: 2, gross: 4, source: 11 }),
    attested: true, pledgeAccount: false },
  { period: 202612, root: "r", total: 54, frozenAt: 1799020800, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: false },
  { period: 202612, root: "r", total: 60, frozenAt: 1799020800, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: true },
  { period: 202613, root: "r", total: 54, frozenAt: 1799020800, leaves: List({ actor: 0, gross: 54, source: 12 }),
    attested: true, pledgeAccount: false })
pure val bindingRequestValues = Set(
  { actor: 1, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 1, network: "solana", expectedVersion: 1, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 1, network: "solana", expectedVersion: 1, claim: 7, expiresAt: 1799020801, destination: "attester", walletSigned: true, automatic: false },
  { actor: 2, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "attester", walletSigned: true, automatic: false },
  { actor: 2, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 2, network: "solana", expectedVersion: 1, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 1, network: "other", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 1, network: "other", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "attester", walletSigned: true, automatic: false },
  { actor: 1, network: "other", expectedVersion: 1, claim: 7, expiresAt: 1799020801, destination: "attester", walletSigned: true, automatic: false },
  { actor: 2, network: "other", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 2, network: "other", expectedVersion: 1, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 1, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1796342399, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 2, network: "other", expectedVersion: 0, claim: 7, expiresAt: 1796342399, destination: "attester", walletSigned: true, automatic: false },
  { actor: 1, network: "solana", expectedVersion: 0, claim: 0, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 2, network: "other", expectedVersion: 1, claim: 0, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: false },
  { actor: 1, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "vault", walletSigned: true, automatic: false },
  { actor: 2, network: "other", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "vault", walletSigned: true, automatic: false },
  { actor: 1, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: false, automatic: false },
  { actor: 2, network: "other", expectedVersion: 1, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: false, automatic: false },
  { actor: 1, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: true },
  { actor: 1, network: "solana", expectedVersion: 0, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: false, automatic: true },
  { actor: 1, network: "solana", expectedVersion: 1, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: true },
  { actor: 1, network: "solana", expectedVersion: 1, claim: 8, expiresAt: 1799020801, destination: "other", walletSigned: true, automatic: true },
  { actor: 1, network: "solana", expectedVersion: 2, claim: 7, expiresAt: 1799020801, destination: "wallet", walletSigned: true, automatic: true })
pure val payRequestValues = Set(
  { source: 0, expectedVersion: 1, destination: "wallet", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 0, expectedVersion: 1, destination: "wallet", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: true },
  { source: 1, expectedVersion: 1, destination: "wallet", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 1, expectedVersion: 1, destination: "wallet", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: true },
  { source: 2, expectedVersion: 1, destination: "wallet", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 2, expectedVersion: 1, destination: "wallet", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: true },
  { source: 10, expectedVersion: 1, destination: "wallet", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 10, expectedVersion: 1, destination: "wallet", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: true },
  { source: 0, expectedVersion: 1, destination: "attester", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 1, expectedVersion: 1, destination: "attester", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 2, expectedVersion: 1, destination: "attester", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: true },
  { source: 10, expectedVersion: 1, destination: "attester", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: true },
  { source: 1, expectedVersion: 0, destination: "wallet", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 10, expectedVersion: 0, destination: "wallet", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: true },
  { source: 2, expectedVersion: 1, destination: "vault", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: true },
  { source: 0, expectedVersion: 1, destination: "wallet", account: { kind: Token2022, initialized: false, extensions: List() }, transferOk: true },
  { source: 10, expectedVersion: 1, destination: "wallet", account: { kind: Token2022, initialized: true, extensions: List("MemoTransfer") }, transferOk: true },
  { source: 1, expectedVersion: 1, destination: "wallet", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: false },
  { source: 10, expectedVersion: 1, destination: "wallet", account: { kind: Token2022, initialized: true, extensions: List("ImmutableOwner") }, transferOk: false },
  { source: 2, expectedVersion: 1, destination: "attester", account: { kind: ClassicSpl, initialized: true, extensions: List() }, transferOk: false })
pure val expectedUnsettledValues = Set(54, 60)
pure val releasedAmountValues = Set(4, 54, 60)
pure val destinationValues = Set("wallet", "attester", "vault")
pure val expectedVersionValues = Set(0, 1)
pure val versionValues = Set(1, 2)
pure val obligationValues = Set(0, 1, 10)
pure val timestampValues = Set(1796342400, 1796342401, 1799020800, 1801699200)
pure val nowValues = Set(1793491200, 1796342400)
pure val weight_upgradeProgram = 4
pure val weight_initializeConfig = 4
pure val weight_initialize = 1
pure val weight_initializeNative = 1
pure val weight_deposit = 5
pure val weight_depositNative = 5
pure val weight_commit = 4
pure val weight_commitBounty = 3
pure val weight_commitSponsoredBounty = 3
pure val weight_bindWallet = 2
pure val weight_pay = 2
pure val weight_payNative = 3
pure val weight_commitMonthly = 2
pure val weight_commitMonthlyAward = 6
pure val weight_releaseMonthlyAward = 6
pure val weight_releaseMonthlyReserve = 3
pure val weight_vetoBinding = 3
pure val weight_tick = 2
pure val eval_witness_sometimesPledgeOpenAfterAdmission = (
  ("upgradeProgram", "upgrader"),
  ("initializeConfig", "attester", "fees", "rotator", "upgrader"),
  ("initialize", { project: "slop", network: "solana", identity: "attester", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::Ordinary }, noMint, "owner"),
  ("deposit", 100, { kind: ClassicSpl, initialized: true, extensions: List() }, true, "owner"),
  ("setMonthlyCommitment", 100, true, "owner"),
  ("pledgeMonth", 202612, 4, "owner"),
  ("tick", 1799020800, "owner"),
  ("commitMonthly", { period: 202612, root: "r", total: 54, frozenAt: 1799020800,
    leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), attested: true, pledgeAccount: false }, "owner"))
pure val eval_witness_sometimesAwardReleased = (
  ("upgradeProgram", "upgrader"),
  ("initializeConfig", "attester", "fees", "rotator", "upgrader"),
  ("initialize", { project: "slop", network: "solana", identity: "attester", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::Ordinary }, noMint, "owner"),
  ("deposit", 100, { kind: ClassicSpl, initialized: true, extensions: List() }, true, "owner"),
  ("setMonthlyCommitment", 100, true, "owner"),
  ("tick", 1796342400, "owner"),
  ("commitMonthly", { period: 202611, root: "r", total: 54, frozenAt: 1796342400,
    leaves: List({ actor: 0, gross: 54, source: 12 }), attested: true, pledgeAccount: false }, "owner"),
  ("releaseMonthlyAward", 202611, { actor: 0, gross: 54, source: 12 }, "owner"))
pure val eval_witness_sometimesLeafCommitted = (
  ("upgradeProgram", "upgrader"),
  ("initializeConfig", "attester", "fees", "rotator", "upgrader"),
  ("initialize", { project: "slop", network: "solana", identity: "attester", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::Ordinary }, noMint, "owner"),
  ("deposit", 100, { kind: ClassicSpl, initialized: true, extensions: List() }, true, "owner"),
  ("setMonthlyCommitment", 100, true, "owner"),
  ("tick", 1796342400, "owner"),
  ("commitMonthly", { period: 202611, root: "r", total: 54, frozenAt: 1796342400,
    leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), attested: true, pledgeAccount: false }, "owner"),
  ("commitMonthlyAward", 202611, { actor: 1, gross: 50, source: 10 }, "owner"))
pure val eval_witness_sometimesWholeReserveReleased = (
  ("upgradeProgram", "upgrader"),
  ("initializeConfig", "attester", "fees", "rotator", "upgrader"),
  ("initialize", { project: "slop", network: "solana", identity: "attester", feeRecipient: "fees", delay: 0, rotationDelay: 0, purpose: L::Ordinary }, noMint, "owner"),
  ("deposit", 100, { kind: ClassicSpl, initialized: true, extensions: List() }, true, "owner"),
  ("setMonthlyCommitment", 100, true, "owner"),
  ("tick", 1796342400, "owner"),
  ("commitMonthly", { period: 202611, root: "r", total: 60, frozenAt: 1796342400,
    leaves: List({ actor: 1, gross: 50, source: 10 }, { actor: 2, gross: 4, source: 11 }), attested: true, pledgeAccount: false }, "owner"),
  ("releaseMonthlyReserve", 202611, 60, 60, true, "owner"))
```
