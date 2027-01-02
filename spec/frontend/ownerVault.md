# Owner vault setup and transfers

PRD sections 6, 9 and 11: the project owner creates the project's vault with
their own wallet, Slop registers it only from a finalized matching creation,
and the owner deposits into and withdraws from the registered vault. On these pages Slop
signs nothing. Sources at Slop development `87a26cc98`:
`src/OwnerVaultSetup.tsx` (creation, registration and its automatic check),
`src/VaultActions.tsx` (deposit and withdrawal, the automatic chain check at
`:123–130,263–269`, the unclear-result recovery at `:397`) and
`src/OwnerPresentation.tsx`. It succeeds the retained `ui_owner_vault_setup`,
`ui_owner_vault_setup_storage`, `ui_vault_auto_register`,
`ui_vault_auto_check`, `ui_vault_recovery` and `ui_owner_recovery_lifetime`
models. The included-creation funding offer is the
[provisional vault](./provisionalVault.md), the one-signature deposit the
[batched deposit](./batchedDeposit.md); the [vault](../settlement/vault.md)
and [vault snapshots](../settlement/vaultSnapshots.md) own balances and
registration.

One instance is one browser context on one project's vault: the owner's
creation flow and the registered vault's transfer flow, which the public
project page's deposit also uses. The sender `by` is the signed-in account
(positive), the server (`0`), the wallet and chain adapter (`-1`), the page's
timer (`-2`), the tab's visibility (`-3`) or the person in a tab with no
session (`-4`). Each owner flow's saved request is a
[wallet attempt](./walletAttempt.md) in the flow's one slot for this vault,
which records the account that saved it. Only that account sees or resumes
the attempt, but until it is recovered it blocks a new send by any account,
unlike the per-account slots of the wallet attempt. A deposit-only request is
the tab's own slot (owner `0`), which every account in the tab sees.

## Story: Create and register the vault without asking the wallet twice

### A flow sends only after storage saves its attempt

The owner reviews the creation against the current project revision, or a
deposit or withdrawal against the registered vault. Sending creates the
flow's slot first; an occupied slot, including one another account left in
this browser, or a storage failure asks nothing of the wallet.

The public project page's deposit is deposit-only
([projections](./projections.md), "The public page offers only a deposit,
after the no-refund disclosure"; development `src/PublicVaultFunding.tsx`
with `VaultActions depositOnly`, keyed by the vault alone in
`src/lib/pending-attempt.ts` `vaultActionKey`): any connected wallet may
review and send it, signed in or not, once the vault is registered. It is
never a withdrawal and releases nothing: the person sends their own funds to
the registered vault. Its saved request is the tab's slot, so signing in or
out neither hides nor resumes it for someone else, and whoever is in the tab
checks, recovers or clears it. Creation, registration and withdrawal stay the
signed-in owner's alone.

A review that was never sent is replaced by the next one: the owner, or the
deposit-only form's person, may review again after changing the amount, the
action or the wallet, as development's `inspect` replaces its review whenever
no attempt is pending (`src/VaultActions.tsx:260–306`). Only a flow whose
request is awaiting the wallet, sent or unclear refuses a new review.

```quint
import walletAttempt as WA from "./walletAttempt"
import projections as P from "./projections"
import vaultLocks as VL from "./vaultLocks"
import money as M from "../settlement/money"
type Target = Creation | Transfer
type Phase = Idle | Reviewed | Awaiting | Sent | Unclear | Done | Failed
type Origin = NoCheck | AutoCheck | OwnerCheck
type Answer = StillPending | IncludedRead | FinalRead | Refused | Reverted | ReadFailed
type Notice = Quiet | StorageBlocked | Occupied | WithdrawalRefused | Received | CheckFailed | Registered | Counted | TransferFailed
  | LockedFundsRefused
type Flow = { phase: Phase, slot: WA::Attempt, slotOwner: int, awaiting: str, sentLifetime: int, inflight: Origin,
  autoAsks: int, refusals: int, stopped: bool, hiddenAsks: int, depositOnly: bool }
type OwnerVault = { owner: int, lifetime: int, editing: bool, creation: Flow, transfer: Flow, notice: Notice, lateReplies: int,
  used: List[str], hidden: bool }
pure val server = 0
pure val adapter = -1
pure val timer = -2
pure val tab = -3
pure val visitor = -4
pure def autoAskLimit(target: Target): int = if (target == Creation) 120 else 240
pure val hiddenAskLimit = 120
pure val refusalLimit = 3
pure val idleFlow: Flow = { phase: Idle, slot: WA::noAttempt, slotOwner: 0, awaiting: "", sentLifetime: 0, inflight: NoCheck,
  autoAsks: 0, refusals: 0, stopped: false, hiddenAsks: 0, depositOnly: false }
pure val initial: OwnerVault = { owner: 0, lifetime: 1, editing: false, creation: idleFlow, transfer: idleFlow, notice: Quiet, lateReplies: 0,
  used: List(), hidden: false }
pure val registeredPage: OwnerVault = { ...initial, creation: { ...idleFlow, phase: Done } }
pure def flowOf(v: OwnerVault, target: Target): Flow = if (target == Creation) v.creation else v.transfer
pure def withFlow(target: Target, flow: Flow, v: OwnerVault): OwnerVault =
  if (target == Creation) { ...v, creation: flow } else { ...v, transfer: flow }
pure def visibleTo(flow: Flow, account: int): bool =
  flow.slot != WA::noAttempt and (flow.slotOwner == account or flow.slotOwner == 0)
pure def tabSlot(flow: Flow): bool = flow.slot != WA::noAttempt and flow.slotOwner == 0
pure def actor(v: OwnerVault): int = if (v.owner > 0) v.owner else visitor
pure def mayAct(v: OwnerVault, flow: Flow, who: int): bool =
  if (flow.depositOnly) who == actor(v) else (v.owner > 0 and who == v.owner)
pure def resumed(flow: Flow, account: int): Flow =
  val own = visibleTo(flow, account)
  { ...flow, inflight: NoCheck, awaiting: "", autoAsks: 0, refusals: 0, stopped: false, hiddenAsks: 0,
    phase: if (flow.phase == Done) Done
      else if (not(own)) Idle else if (flow.slot.hash != "" or flow.slot.candidate != "") Sent else Unclear }
pure def canSignIn(v: OwnerVault, account: int, by: int): bool = account > 0 and by == account and account != v.owner
  and v.lifetime < 9007199254740991
pure def signIn(v: OwnerVault, account: int, by: int): OwnerVault = { ...v, owner: account, lifetime: v.lifetime + 1,
  editing: false, notice: Quiet, creation: resumed(v.creation, account), transfer: resumed(v.transfer, account) }
pure def canSignOut(v: OwnerVault, by: int): bool = v.owner > 0 and by == v.owner
pure def signOut(v: OwnerVault, by: int): OwnerVault = { ...v, owner: 0, lifetime: v.lifetime + 1, editing: false,
  notice: Quiet, creation: resumed(v.creation, 0), transfer: resumed(v.transfer, 0) }
pure def canReview(v: OwnerVault, target: Target, withdrawal: M::Amount, pool: P::PoolFacts, by: int): bool =
  v.owner > 0 and by == v.owner and (flowOf(v, target).phase == Idle or flowOf(v, target).phase == Failed
    or flowOf(v, target).phase == Reviewed or (target == Transfer and v.transfer.phase == Done))
  and (if (target == Creation) v.creation.phase != Done else v.creation.phase == Done)
pure def reviewed(flow: Flow, depositOnly: bool): Flow = { ...flow, phase: Reviewed, depositOnly: depositOnly, inflight: NoCheck,
  autoAsks: 0, refusals: 0, stopped: false, hiddenAsks: 0 }
pure def canReviewDeposit(v: OwnerVault, by: int): bool = by == actor(v) and v.creation.phase == Done
  and (v.transfer.phase == Idle or v.transfer.phase == Failed or v.transfer.phase == Done or v.transfer.phase == Reviewed)
pure def reviewDeposit(v: OwnerVault, by: int): OwnerVault = withFlow(Transfer, reviewed(v.transfer, true), { ...v, notice: Quiet })
```

### The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first

A vault is created only by a wallet the owner has confirmed on the vault's
network. The owner confirms it in the setup form itself, which stays open
with the wallet connected (operator decision, 24 December 2026). The
[wallet registry](../backend/wallets.md) registers the address for that
network's chain alone and asks the wallet for one signature. The owner's
other networks keep the wallets saved for them. The form says beforehand
that the GitHub identity and the address become public for good. When the
chain already has a different saved address, confirmed or not, the form
shows it beside the connected one, and nothing is registered until the owner
presses the button.

The confirmation reads the saved wallets again first. If it would replace an
address the form did not show, it registers nothing and asks the owner to
reload. If the connected address turns out to be confirmed already, it asks
for no signature. It also registers nothing when the signed-in account, or
the connected EVM wallet's account, is no longer the one the form shows. A
second press while the wallet is open asks for nothing more. A declined
signature leaves the address saved but unconfirmed and the form usable, and
the form says to press the same button again. Once the wallet is confirmed the server
reviews the creation as before.

The form shows a control only while it applies. Before the wallet is
confirmed these are the network, the connection and the confirmation. After
it, the automatic-payment choice and the button that creates the vault take
their place. Recovering an existing vault and reading the options again sit
in one closed section at the bottom. When the options could not be read, or a
message asks to read them again, that button stands beside the message.

```quint
import wallets as W from "../backend/wallets"
import walletConsent as WC from "./walletConsent"
pure def setupReplaces(savedWallets: List[WC::ClaimableWallet], setupChain: W::WalletChain, setupWallet: str): str =
  savedWallets.select(w => w.chain == setupChain and w.address != setupWallet).listMap(w => w.address).nthOr(0, "")
pure def setupConfirmed(savedWallets: List[WC::ClaimableWallet], setupChain: W::WalletChain, setupWallet: str): bool =
  savedWallets.some(w => w.chain == setupChain and w.confirmed and w.address == setupWallet)
type SetupControl = ConfirmControl | AutomaticControl | CreateControl | RecoverControl
pure def setupShows(control: SetupControl, setupConnected: bool, setupWalletConfirmed: bool): bool = match control {
  | ConfirmControl => setupConnected and not(setupWalletConfirmed)
  | AutomaticControl => setupConnected and setupWalletConfirmed
  | CreateControl => setupConnected and setupWalletConfirmed
  | RecoverControl => not(setupConnected)
}
pure def lawNothingIsCreatedBeforeTheWalletIsConfirmed(control: SetupControl, setupConnected: bool): bool =
  (control == AutomaticControl or control == CreateControl) implies not(setupShows(control, setupConnected, false))
pure val controlValues = Set(ConfirmControl, AutomaticControl, CreateControl, RecoverControl)
pure val setupConnectedValues = Set(true, false)
pure def setupMayRegister(shownWallets: List[WC::ClaimableWallet], savedWallets: List[WC::ClaimableWallet],
  setupChain: W::WalletChain, setupWallet: str): bool =
  setupReplaces(savedWallets, setupChain, setupWallet) == ""
    or setupReplaces(savedWallets, setupChain, setupWallet) == setupReplaces(shownWallets, setupChain, setupWallet)
pure def afterSetupConfirmation(savedWallets: List[WC::ClaimableWallet], setupChain: W::WalletChain, setupWallet: str): List[WC::ClaimableWallet] =
  savedWallets.select(w => w.chain != setupChain).append({ chain: setupChain, address: setupWallet, confirmed: true })
pure def lawAnUnseenAddressIsNeverReplaced(shownWallets: List[WC::ClaimableWallet], savedWallets: List[WC::ClaimableWallet],
  setupChain: W::WalletChain, setupWallet: str): bool =
  (setupMayRegister(shownWallets, savedWallets, setupChain, setupWallet) and setupReplaces(savedWallets, setupChain, setupWallet) != "")
    implies setupReplaces(shownWallets, setupChain, setupWallet) == setupReplaces(savedWallets, setupChain, setupWallet)
pure def lawConfirmingAllowsTheReview(savedWallets: List[WC::ClaimableWallet], setupChain: W::WalletChain, setupWallet: str): bool =
  setupConfirmed(afterSetupConfirmation(savedWallets, setupChain, setupWallet), setupChain, setupWallet)
pure def lawOtherNetworksKeepTheirWallet(savedWallets: List[WC::ClaimableWallet], setupChain: W::WalletChain, setupWallet: str,
  heldWallet: WC::ClaimableWallet): bool =
  heldWallet.chain != setupChain implies
    (savedWallets.includes(heldWallet) iff afterSetupConfirmation(savedWallets, setupChain, setupWallet).includes(heldWallet))
pure val setupChainValues = Set(W::Base, W::Robinhood, W::Solana)
pure val setupWalletValues = Set("w1", "w2")
pure val heldWalletValues = Set({ chain: W::Base, address: "w1", confirmed: true }, { chain: W::Robinhood, address: "w2", confirmed: false })
pure val savedWalletsValues = Set(List(), List({ chain: W::Base, address: "w1", confirmed: true }),
  List({ chain: W::Base, address: "w2", confirmed: false }, { chain: W::Robinhood, address: "w2", confirmed: false }))
pure val shownWalletsValues = Set(List(), List({ chain: W::Base, address: "w1", confirmed: true }),
  List({ chain: W::Base, address: "w2", confirmed: false }))
```

### A deposit asks the wallet only while the vault holds no more than its review showed

A review shows the vault's free funds, and someone else, or the same person in
another tab, may deposit while it is open. Every deposit this site sends,
alone or in one request with an approval or a lock, on every page and network,
reads the vault's live free funds once more after everything else is prepared
and immediately before the wallet is asked. When they are higher than the
review showed, nothing is sent, the review closes and the page says how much
the vault received. When they cannot be read, nothing is sent and the page
says so; any other failed read says its own reason. The tab remembers a
deposit as sent only after this check, as the wallet is asked, so a stopped
one leaves nothing behind. A token approval moves no money into the vault
and is not held back; the review that follows it is compared with the one the
approval was given for.

A registered vault's free funds are read as of the finalized block, so a deposit
that is in a block but not final yet is not among them, and a second person
could be asked for the same money. On EVM networks a deposit review therefore
opens, and a deposit is sent, only after the vault's deposited total and free
funds are also read in the latest block, after the finalized ones. The same
finalized totals are compared with the review and with the latest block, and
the finalized block is not read again in between, so a deposit that becomes
final while the page checks is still seen. When either is higher in the latest
block, a deposit has arrived: no review opens, nothing is sent, an
open review closes, and the page says how much arrived, that it is waiting to be
final and that nothing needs to be sent now, and offers to check again. The
deposited total only grows with deposits, so a payout or a withdrawal in the
same blocks does not hide one; free funds that are only lower stop nothing.
Money released back into the free funds can stop a deposit until it is final: a
deposit held back for some minutes is accepted, one sent twice is not. When the
latest block cannot be read, nothing is sent. Somebody who means to add more
waits until the first deposit is final. A new vault that is not registered yet
is read in the latest block alone, so an arrived deposit is already among its
free funds. A Solana vault is read finalized only, so there a deposit that is
not final yet does not count.

```quint
type SendAnswer = DepositAsked | ReceivedSince | DepositArriving | BalanceUnread
type SeenFunds = { deposited: M::Amount, free: M::Amount }
pure def depositArrived(finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  M::compareAmounts(latestFunds.deposited, finalFunds.deposited) > 0 or M::compareAmounts(latestFunds.free, finalFunds.free) > 0
pure def arriving(finalFunds: SeenFunds, latestFunds: SeenFunds): M::Amount =
  if (M::compareAmounts(latestFunds.deposited, finalFunds.deposited) > 0) M::subtractAmounts(latestFunds.deposited, finalFunds.deposited)
  else if (M::compareAmounts(latestFunds.free, finalFunds.free) > 0) M::subtractAmounts(latestFunds.free, finalFunds.free) else M::zero
pure def sendAnswer(openedFree: M::Amount, heldRead: bool, finalFunds: SeenFunds, latestFunds: SeenFunds): SendAnswer =
  if (not(heldRead)) BalanceUnread
  else if (M::compareAmounts(finalFunds.free, openedFree) > 0) ReceivedSince
  else if (depositArrived(finalFunds, latestFunds)) DepositArriving else DepositAsked
pure def lawAnUnreadBalanceSendsNothing(openedFree: M::Amount, finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  sendAnswer(openedFree, false, finalFunds, latestFunds) == BalanceUnread
pure def lawMoneyReceivedMeanwhileStopsTheSend(openedFree: M::Amount, heldRead: bool, finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  M::compareAmounts(finalFunds.free, openedFree) > 0 implies sendAnswer(openedFree, heldRead, finalFunds, latestFunds) != DepositAsked
pure def lawADepositThatIsNotFinalStopsTheSend(openedFree: M::Amount, heldRead: bool, finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  depositArrived(finalFunds, latestFunds) implies sendAnswer(openedFree, heldRead, finalFunds, latestFunds) != DepositAsked
pure def lawMoreInTheLatestBlockThanTheReviewStopsTheSend(openedFree: M::Amount, heldRead: bool, finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  (M::validAmount(openedFree) and M::validAmount(finalFunds.free) and M::validAmount(latestFunds.free) and M::compareAmounts(latestFunds.free, openedFree) > 0)
    implies sendAnswer(openedFree, heldRead, finalFunds, latestFunds) != DepositAsked
pure def lawAnUnchangedBalanceIsAsked(openedFree: M::Amount, finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  (M::compareAmounts(finalFunds.free, openedFree) <= 0 and not(depositArrived(finalFunds, latestFunds)))
    implies sendAnswer(openedFree, true, finalFunds, latestFunds) == DepositAsked
pure def lawAHigherLatestBalanceHasArrived(finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  M::compareAmounts(latestFunds.free, finalFunds.free) > 0 implies depositArrived(finalFunds, latestFunds)
pure def lawAPayoutDoesNotHideADeposit(finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  M::compareAmounts(latestFunds.deposited, finalFunds.deposited) > 0 implies depositArrived(finalFunds, latestFunds)
pure def lawALowerLatestBalanceStopsNothing(finalFunds: SeenFunds, latestFunds: SeenFunds): bool =
  (M::compareAmounts(latestFunds.free, finalFunds.free) <= 0 and M::compareAmounts(latestFunds.deposited, finalFunds.deposited) <= 0)
    implies not(depositArrived(finalFunds, latestFunds))
pure val finalFundsValues = Set({ deposited: M::zero, free: M::zero }, { deposited: List(500), free: List(500) })
pure val latestFundsValues = Set({ deposited: M::zero, free: M::zero }, { deposited: List(500), free: M::zero },
  { deposited: List(500), free: List(500) }, { deposited: List(0, 1), free: List(500) }, { deposited: List(500), free: List(0, 1) })
pure val openedFreeValues = Set(M::zero, List(500))
pure val heldReadValues = Set(true, false)
```

### A withdrawal that would break the month's promise is refused on Slop's pages

`withdrawal` is the gross amount of a withdrawal review, zero for a deposit.
Both refusals below apply only to a withdrawal, as on development
(`src/VaultActions.tsx:264–287`): a deposit review is never refused by them,
even when the lock read shows free funds below the locked total.
While the month is Funded, the review refuses an amount that would leave the
vault below what contributors were shown
([projections](./projections.md), `withdrawalAllowedOnSlopPages`). A vault
without month locks does not enforce this itself. For a vault with month
locks, `locks` carries the review's read of its open locked total: the review
refuses, before the wallet is asked, a withdrawal into the locked funds, and
the page's promise guard applies to that vault only from 12 January 2027, when
money nobody locked can fund a month, and never to a month Funded by pledges ([month locks](./vaultLocks.md), `withdrawalAllowed`).

```quint
pure def review(v: OwnerVault, target: Target, withdrawal: M::Amount, pool: P::PoolFacts, locks: VL::VaultLocks, by: int): OwnerVault =
  val withdrawing = target == Transfer and M::positiveAmount(withdrawal)
  if (withdrawing and VL::lockRefusesWithdrawal(locks, withdrawal)) { ...v, notice: LockedFundsRefused }
  else if (withdrawing and not(VL::withdrawalAllowed(pool, locks, withdrawal))) { ...v, notice: WithdrawalRefused }
  else withFlow(target, reviewed(flowOf(v, target), false), { ...v, notice: Quiet })
pure def canSend(v: OwnerVault, target: Target, identity: str, stored: bool, by: int): bool =
  mayAct(v, flowOf(v, target), by) and flowOf(v, target).phase == Reviewed and identity != "" and not(v.used.includes(identity))
pure def send(v: OwnerVault, target: Target, identity: str, stored: bool, by: int): OwnerVault =
  val flow = flowOf(v, target)
  if (not(stored)) { ...v, notice: StorageBlocked }
  else if (not(WA::mayCreate(flow.slot))) { ...v, notice: Occupied }
  else withFlow(target, { ...flow, phase: Awaiting, awaiting: identity, slotOwner: if (flow.depositOnly) 0 else v.owner,
    sentLifetime: v.lifetime,
    slot: { ...WA::noAttempt, identity: identity, bytesId: if (target == Creation) "creation" else "transfer" } },
    { ...v, notice: Quiet, used: v.used.append(identity) })
```

### A wallet reply settles only its own attempt; an unclear one waits for the owner

A returned hash is saved with compare-and-set; a decline clears the exact
unsigned record. Each reply carries the page lifetime its request was sent
in, and is applied once. A page opens in lifetime 1 and every sign-in or
sign-out starts the next one, so a visitor who never signs in has a lifetime
too: the hash of their deposit is recorded, and their decline returns to the
review, exactly as the owner's. A recorded send lifetime of 0 means no
request waits for a reply. A reply after an account change or sign-out still
lands in its own account's slot and leaves the notice alone. It changes
nothing on screen while another account or no one is signed in. If the same
account has signed in again and is shown its resumed attempt, that attempt
shows the reply's effect on its slot: a hash saved on the unsigned record
shows it as sent, and a decline that cleared the record shows it as idle. A
deposit-only request is the tab's, so a late reply to it settles what the tab
shows to whoever is in it. An unclear result keeps
the attempt: the owner checks wallet activity, then either enters the hash
or explicitly confirms nothing was sent, which clears the slot and allows a
new send. Signing in again with the same account resumes its saved attempt;
another account never sees an owner flow's attempt.

```quint
pure def canWalletReply(v: OwnerVault, target: Target, lifetime: int, identity: str, reply: WA::Reply, hash: str, by: int): bool =
  by == adapter and identity != "" and flowOf(v, target).slot.identity == identity and reply != WA::NoReply
    and ((reply == WA::Signed) iff (hash != "")) and lifetime > 0 and lifetime == flowOf(v, target).sentLifetime
    and (lifetime < v.lifetime or flowOf(v, target).awaiting == identity)
pure def walletReply(v: OwnerVault, target: Target, lifetime: int, identity: str, reply: WA::Reply, hash: str, by: int): OwnerVault =
  val flow = flowOf(v, target)
  val expected = { ...WA::noAttempt, identity: identity, bytesId: flow.slot.bytesId }
  val slot = if (reply == WA::Signed) WA::compareAndSet(flow.slot, expected, { ...flow.slot, hash: hash })
    else if (reply == WA::Declined) WA::compareAndClear(flow.slot, expected) else flow.slot
  val kept = { ...flow, slot: slot, sentLifetime: 0 }
  val shown = visibleTo(flow, v.owner) and (flow.phase == Unclear or flow.phase == Sent)
  if (lifetime < v.lifetime) withFlow(target, { ...kept, phase: if (shown) resumed(kept, v.owner).phase else flow.phase },
    { ...v, lateReplies: v.lateReplies + 1 })
  else withFlow(target, { ...flow, slot: slot, awaiting: "", sentLifetime: 0,
    phase: if (reply == WA::Signed) Sent else if (reply == WA::Declined) Reviewed else Unclear }, v)
pure def depositAsked(identity: str): OwnerVault =
  send(reviewDeposit(registeredPage, visitor), Transfer, identity, true, visitor)
pure def lawASignedOutDepositIsRecordedAsSent(identity: str, hash: str): bool =
  (identity != "" and hash != "") implies (
    canWalletReply(depositAsked(identity), Transfer, depositAsked(identity).lifetime, identity, WA::Signed, hash, adapter)
    and walletReply(depositAsked(identity), Transfer, depositAsked(identity).lifetime, identity, WA::Signed, hash, adapter).transfer.phase == Sent
    and walletReply(depositAsked(identity), Transfer, depositAsked(identity).lifetime, identity, WA::Signed, hash, adapter).transfer.slot.hash == hash)
pure def lawASignedOutDeclineReturnsToTheReview(identity: str): bool =
  identity != "" implies (
    canWalletReply(depositAsked(identity), Transfer, depositAsked(identity).lifetime, identity, WA::Declined, "", adapter)
    and walletReply(depositAsked(identity), Transfer, depositAsked(identity).lifetime, identity, WA::Declined, "", adapter).transfer.phase == Reviewed
    and walletReply(depositAsked(identity), Transfer, depositAsked(identity).lifetime, identity, WA::Declined, "", adapter).transfer.slot == WA::noAttempt)
pure def canConfirmUnsent(v: OwnerVault, target: Target, by: int): bool = mayAct(v, flowOf(v, target), by)
  and flowOf(v, target).phase == Unclear
pure def confirmUnsent(v: OwnerVault, target: Target, by: int): OwnerVault =
  val flow = flowOf(v, target)
  withFlow(target, { ...flow, phase: Reviewed, slot: WA::compareAndClear(flow.slot, flow.slot) }, v)
pure def canEnterCandidate(v: OwnerVault, target: Target, candidate: str, by: int): bool = mayAct(v, flowOf(v, target), by)
  and candidate != "" and (flowOf(v, target).phase == Unclear or flowOf(v, target).phase == Sent)
  and flowOf(v, target).slot.hash == "" and flowOf(v, target).inflight == NoCheck
pure def enterCandidate(v: OwnerVault, target: Target, candidate: str, by: int): OwnerVault =
  val flow = flowOf(v, target)
  withFlow(target, { ...flow, phase: Sent, slot: WA::compareAndReplace(flow.slot, flow.slot, { ...flow.slot, candidate: candidate }) }, v)
```

## Story: Check registration and transfers automatically without retiring the owner

### A timer asks only for a wallet-returned hash the owner is not editing

The page asks the server to register a saved creation, or reads the chain
for a saved transfer, without a click: only for a hash the wallet returned,
while the owner is not editing it and no check runs: a creation at most 120
times while the tab is shown, a transfer at most 240 times (development
`src/OwnerVaultSetup.tsx` `AUTO_REGISTER_ATTEMPTS`, `src/VaultActions.tsx`
`AUTO_CHECK_ATTEMPTS` at 67fd54fd4). The owner's button asks the same question for any saved hash or candidate. An
owner action retires an automatic check in flight, never the reverse; a
retired answer and an answer from an earlier lifetime are discarded. No
check opens a wallet prompt. While the tab is hidden a transfer is not
checked and spends nothing, and a creation keeps being asked on its own
limit of 120 background asks, spending no attempt; past it the timer waits
until the tab is shown (PRD section 6, operator decision, 17 November 2026;
development `src/lib/vault-auto-register.ts` and
`formal/models/ui/ui_vault_auto_register.qnt` at `df21e37b7`). A creation
that has spent all 120 background asks lies beyond a simulation's twenty
events; `alwaysBackgroundAsksWithinLimit` bounds it, and
`sometimesHiddenCreationWaits` witnesses a sent creation waiting in a hidden
tab.

```quint
pure def canEdit(v: OwnerVault, editing: bool, by: int): bool = v.owner > 0 and by == v.owner and editing != v.editing
pure def edit(v: OwnerVault, editing: bool, by: int): OwnerVault =
  val retire = if (editing) NoCheck else v.creation.inflight
  { ...v, editing: editing, creation: { ...v.creation, inflight: if (v.creation.inflight == AutoCheck) retire else v.creation.inflight } }
pure def canAsk(v: OwnerVault, target: Target, origin: Origin, by: int): bool =
  val flow = flowOf(v, target)
  (v.owner > 0 or flow.depositOnly) and flow.phase == Sent and
  (if (origin == AutoCheck) by == timer and flow.slot.hash != "" and not(v.editing) and flow.inflight == NoCheck
      and not(flow.stopped) and flow.autoAsks < autoAskLimit(target)
      and (not(v.hidden) or (target == Creation and flow.hiddenAsks < hiddenAskLimit))
    else origin == OwnerCheck and mayAct(v, flow, by) and flow.inflight != OwnerCheck)
pure def ask(v: OwnerVault, target: Target, origin: Origin, by: int): OwnerVault =
  val flow = flowOf(v, target)
  val background = origin == AutoCheck and v.hidden
  withFlow(target, { ...flow, inflight: origin, autoAsks: flow.autoAsks + (if (origin == AutoCheck and not(background)) 1 else 0),
    hiddenAsks: flow.hiddenAsks + (if (background) 1 else 0) }, v)
pure def canSetTabHidden(v: OwnerVault, hidden: bool, by: int): bool = by == tab and hidden != v.hidden
pure def setTabHidden(v: OwnerVault, hidden: bool, by: int): OwnerVault = { ...v, hidden: hidden }
```

### Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request

The server registers only a finalized matching creation and answers pending
before finality, and an unrelated transaction is refused. A transfer read in
a canonical block that is not final shows as received and counts nothing; a
final read counts it; a later read that no longer sees it withdraws the
notice. A refusal or failed read keeps the saved request. A reverted creation
or transfer fails the flow: it clears the slot, stops the timer and shows the
failure, and the owner may review and send again. For a creation, three
refusals in a row or a refusal the owner saw from the button also stop the
timer; a transfer keeps being checked after refusals, showing the error until
a later success withdraws it. A finalized result clears the slot.

```quint
pure def canAnswer(v: OwnerVault, target: Target, lifetime: int, origin: Origin, result: Answer, by: int): bool =
  lifetime == v.lifetime and origin != NoCheck and flowOf(v, target).inflight == origin and flowOf(v, target).phase == Sent
    and (if (target == Creation) by == server else by == adapter)
pure def answer(v: OwnerVault, target: Target, lifetime: int, origin: Origin, result: Answer, by: int): OwnerVault =
  val flow = { ...flowOf(v, target), inflight: NoCheck }
  val refused = result == Refused or result == ReadFailed
  val refusals = if (refused) flow.refusals + 1 else 0
  val stopped = flow.stopped or result == Reverted
    or (target == Creation and refused and (origin == OwnerCheck or refusals >= refusalLimit))
  if (result == FinalRead) withFlow(target, { ...flow, phase: Done, slot: WA::compareAndClear(flow.slot, flow.slot), refusals: 0 },
    { ...v, notice: if (target == Creation) Registered else Counted })
  else if (result == Reverted) withFlow(target, { ...flow, phase: Failed, slot: WA::compareAndClear(flow.slot, flow.slot),
    stopped: true, refusals: refusals }, { ...v, notice: TransferFailed })
  else withFlow(target, { ...flow, refusals: refusals, stopped: stopped },
    { ...v, notice: if (refused) CheckFailed else if (result == IncludedRead and target == Transfer) Received else Quiet })
```

### Live attempts stay saved, owned and fresh, and only an answer completes a flow

A flow awaiting the wallet still holds its unsigned attempt under the
identity it awaits, with neither a returned hash nor a candidate entered yet
(discovered by the proof). A sent or unclear flow keeps its saved slot, and a
sent one has a hash or a candidate. Automatic asks never exceed 120 for a
creation or 240 for a transfer, and background asks never exceed 120 for a
creation and are none for a transfer. A transfer leaves idle or holds a
saved slot only after the creation is done.

A saved slot belongs to a signed-in account, or to the tab for a deposit-only
transfer only, and a tab slot exists only while its request is awaiting the
wallet, sent or unclear. A flow awaiting the wallet, sent or unclear is the
tab's or the current signed-in account's, and the creation is never
deposit-only. A flow awaits an identity exactly while it awaits the wallet,
and it was sent in the current page lifetime; no recorded send lifetime is
later than the current one. Signed out, the creation is idle or done, the
transfer is idle, done or deposit-only, and nothing is being edited. Every
saved attempt's identity is one recorded as used, so none is reused.

No automatic creation check is in flight while the owner edits, and an owner
check in flight is never replaced by an automatic one. A late wallet reply
leaves the notice and the page lifetime alone, and leaves the phase of any
flow whose attempt the signed-in account could not see as it was. Only a
check's answer moves a flow to done.

```quint
pure def flowSaved(flow: Flow, limit: int): bool =
  (flow.phase == Awaiting implies flow.slot.identity == flow.awaiting and flow.awaiting != ""
    and flow.slot.hash == "" and flow.slot.candidate == "")
  and ((flow.phase == Sent or flow.phase == Unclear) implies flow.slot != WA::noAttempt)
  and (flow.phase == Sent implies (flow.slot.hash != "" or flow.slot.candidate != ""))
  and flow.autoAsks >= 0 and flow.autoAsks <= limit and flow.refusals >= 0
pure def alwaysLiveRequestsAreSaved(v: OwnerVault): bool = flowSaved(v.creation, autoAskLimit(Creation))
  and flowSaved(v.transfer, autoAskLimit(Transfer))
pure def alwaysTransfersNeedRegistration(v: OwnerVault): bool =
  (v.transfer.phase != Idle or v.transfer.slot != WA::noAttempt) implies v.creation.phase == Done
pure def flowOwned(flow: Flow, v: OwnerVault): bool = (flow.slot != WA::noAttempt implies (flow.slotOwner > 0 or flow.depositOnly))
  and flow.slotOwner >= 0
  and (tabSlot(flow) implies flow.depositOnly and (flow.phase == Awaiting or flow.phase == Sent or flow.phase == Unclear))
  and ((flow.phase == Awaiting or flow.phase == Sent or flow.phase == Unclear)
    implies tabSlot(flow) or (flow.slotOwner == v.owner and v.owner > 0))
  and (flow.phase == Awaiting implies flow.sentLifetime == v.lifetime)
  and ((flow.awaiting != "") iff (flow.phase == Awaiting))
  and flow.sentLifetime >= 0 and flow.sentLifetime <= v.lifetime
pure def alwaysAttemptsBelongToTheirAccount(v: OwnerVault): bool = flowOwned(v.creation, v) and flowOwned(v.transfer, v)
  and not(v.creation.depositOnly)
pure def alwaysSignedOutIsIdle(v: OwnerVault): bool = v.owner == 0 implies
  (v.creation.phase == Idle or v.creation.phase == Done)
    and (v.transfer.phase == Idle or v.transfer.phase == Done or v.transfer.depositOnly) and not(v.editing)
pure def alwaysAttemptsFresh(v: OwnerVault): bool = (v.creation.slot.identity == "" or v.used.includes(v.creation.slot.identity))
  and (v.transfer.slot.identity == "" or v.used.includes(v.transfer.slot.identity))
pure def alwaysNoAutoCheckWhileEditing(v: OwnerVault): bool = v.editing implies v.creation.inflight != AutoCheck
pure def alwaysBackgroundAsksWithinLimit(v: OwnerVault): bool = v.creation.hiddenAsks >= 0
  and v.creation.hiddenAsks <= hiddenAskLimit and v.transfer.hiddenAsks == 0
pure def stepOwnerCheckNeverRetired(before: OwnerVault, after: OwnerVault): bool =
  not(before.creation.inflight == OwnerCheck and after.creation.inflight == AutoCheck)
  and not(before.transfer.inflight == OwnerCheck and after.transfer.inflight == AutoCheck)
pure def stepLateReplyChangesNothingShown(before: OwnerVault, after: OwnerVault): bool =
  after.lateReplies > before.lateReplies implies after.notice == before.notice and after.lifetime == before.lifetime
    and (not(visibleTo(before.creation, before.owner)) implies after.creation.phase == before.creation.phase)
    and (not(visibleTo(before.transfer, before.owner)) implies after.transfer.phase == before.transfer.phase)
pure def stepOnlyFinalResultsComplete(before: OwnerVault, via: str, after: OwnerVault): bool =
  (before.creation.phase != Done and after.creation.phase == Done) or (before.transfer.phase != Done and after.transfer.phase == Done)
    implies via == "answer"
pure def sometimesRegisteredWithoutClick(v: OwnerVault): bool = v.creation.phase == Done and v.creation.autoAsks > 0
pure def sometimesUnclearResumed(v: OwnerVault): bool = v.creation.phase == Unclear and v.lifetime > 2
pure def sometimesOtherAccountSeesNothing(v: OwnerVault): bool = v.owner > 0 and v.creation.phase == Idle
  and v.creation.slot != WA::noAttempt and v.creation.slotOwner != v.owner
pure def sometimesWithdrawalRefused(v: OwnerVault): bool = v.notice == WithdrawalRefused
pure def sometimesLockedFundsRefused(v: OwnerVault): bool = v.notice == LockedFundsRefused
pure def sometimesRegisteredFromBackgroundTab(v: OwnerVault): bool = v.creation.phase == Done and v.creation.hiddenAsks > 0
pure def sometimesHiddenCreationWaits(v: OwnerVault): bool = v.hidden and v.creation.phase == Sent and v.creation.inflight == NoCheck
pure def sometimesReceived(v: OwnerVault): bool = v.notice == Received and v.transfer.phase == Sent
pure def sometimesCounted(v: OwnerVault): bool = v.transfer.phase == Done
pure def sometimesTimerStopped(v: OwnerVault): bool = v.creation.stopped and v.creation.phase == Sent
pure def sometimesStorageBlocked(v: OwnerVault): bool = v.notice == StorageBlocked
pure def sometimesLateReply(v: OwnerVault): bool = v.lateReplies > 0
pure def sometimesDepositedWithoutSession(v: OwnerVault): bool = v.owner == 0 and v.transfer.depositOnly and v.transfer.phase == Sent
pure val accountValues = Set(1, 2)
pure val byValues = Set(1, 2, server, adapter, timer, tab, visitor)
pure val lifetimeValues = Set(1, 2, 3)
pure val identityValues = Set("c1", "c2", "t1")
pure val hashValues = Set("", "h1")
pure val candidateValues = Set("h2")
pure val locksValues = VL::locksValues
pure val weight_review = 3
pure val weight_send = 3
pure val weight_walletReply = 4
pure val weight_ask = 4
pure val weight_answer = 6
pure val eval_witness_sometimesDepositedWithoutSession = (("signIn", 1, 1),
  ("review", Creation, M::zero, P::fundedPool, VL::noLocks, 1), ("send", Creation, "c1", true, 1),
  ("walletReply", Creation, 2, "c1", WA::Signed, "h1", adapter), ("ask", Creation, OwnerCheck, 1),
  ("answer", Creation, 2, OwnerCheck, FinalRead, server), ("signOut", 1), ("reviewDeposit", visitor),
  ("send", Transfer, "t1", true, visitor), ("walletReply", Transfer, 3, "t1", WA::Signed, "h1", adapter))
pure val eval_witness_sometimesReceived = (("signIn", 1, 1),
  ("review", Creation, M::zero, P::fundedPool, VL::noLocks, 1), ("send", Creation, "c1", true, 1),
  ("walletReply", Creation, 2, "c1", WA::Signed, "h1", adapter), ("ask", Creation, OwnerCheck, 1),
  ("answer", Creation, 2, OwnerCheck, FinalRead, server),
  ("review", Transfer, M::zero, P::fundedPool, VL::noLocks, 1), ("send", Transfer, "t1", true, 1),
  ("walletReply", Transfer, 2, "t1", WA::Signed, "h1", adapter), ("ask", Transfer, OwnerCheck, 1),
  ("answer", Transfer, 2, OwnerCheck, IncludedRead, adapter))
pure val eval_witness_sometimesCounted = (("signIn", 1, 1),
  ("review", Creation, M::zero, P::fundedPool, VL::noLocks, 1), ("send", Creation, "c1", true, 1),
  ("walletReply", Creation, 2, "c1", WA::Signed, "h1", adapter), ("ask", Creation, OwnerCheck, 1),
  ("answer", Creation, 2, OwnerCheck, FinalRead, server),
  ("review", Transfer, M::zero, P::fundedPool, VL::noLocks, 1), ("send", Transfer, "t1", true, 1),
  ("walletReply", Transfer, 2, "t1", WA::Signed, "h1", adapter), ("ask", Transfer, OwnerCheck, 1),
  ("answer", Transfer, 2, OwnerCheck, FinalRead, adapter))
```
