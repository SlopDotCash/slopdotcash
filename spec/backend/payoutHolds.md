# Payout holds

Operator decision, 26 December 2026: US sanctions law stops Slop Cash from
paying some people. The [blocked places](../cards/places.md) stop a payout
wallet from being set up from there. A hold goes further: it stops every
payment to one GitHub account, including one to a wallet approved earlier,
until an owner releases it. The money stays reserved and no public page or
answer states a hold. The [payout gate](../settlement/payoutHoldGate.md) says
how each payment path uses the hold and what an outsider can still work out.

## Story: Hold one account's payouts

> As an owner of Slop Cash, I want one record that stops every payment to an
> account, so that no payment path has to be told on its own.

### An account is held while any of its holds is not released, and an unread hold never pays

A hold names the account by its GitHub number. It says where it came from: an
administrator, a blocked place or a listed wallet. It keeps the place or the
wallet it rests on, a private reason, who placed it and when. The answer is
clear, held or unread. Every failure to read is unread, and only clear pays.

```quint
type HoldSource = ByAdministrator | ByBlockedPlace | ByListedWallet
type Hold = { source: HoldSource, evidence: str, released: bool }
type HoldAnswer = HoldClear | HoldHeld | HoldUnread
pure def accountHeld(holds: List[Hold]): bool = holds.some(h => not(h.released))
pure def holdAnswer(readWorked: bool, holds: List[Hold]): HoldAnswer =
  if (not(readWorked)) HoldUnread else if (accountHeld(holds)) HoldHeld else HoldClear
pure def mayPayAccount(answer: HoldAnswer): bool = answer == HoldClear
pure def lawAnUnreadHoldNeverPays(holds: List[Hold]): bool = not(mayPayAccount(holdAnswer(false, holds)))
pure def lawAnOpenHoldNeverPays(readWorked: bool, holds: List[Hold]): bool =
  accountHeld(holds) implies not(mayPayAccount(holdAnswer(readWorked, holds)))
pure def lawEveryHoldMustBeReleasedToPay(holds: List[Hold]): bool =
  mayPayAccount(holdAnswer(true, holds)) implies holds.every(h => h.released)
```

### While holds are switched off none is placed, and the Treasury list stops no approval

Operator decision, 29 December 2026: holds are built and switched off. A
payment sender from before the holds cannot read a month that has a closed
part, so the first open hold would stop that month's payments for everyone
still unpaid. Holds are switched on once the new sender runs.

While they are off, an administrator's hold is refused with a message that says
so, a refused place holds nobody, and the hourly job holds nobody for a listed
wallet. A payout wallet is still refused from a [blocked
place](../cards/places.md). The Treasury list plays no part in an approval: it is
not asked, so a list that is missing, old or unreadable delays nobody, and a
wallet on it is approved, and an approval already signed for it stands, as before
holds existed. A hold that is already stored still counts, and an owner can still
release it.

The hourly job does nothing for holds while they are off: it downloads no list,
stores nothing and sends no email about holds, the list, the sender or stuck
withdrawals. So there is no copy of the list yet, and [stablecoin](../fees/projectPayments.md)
and [bank](../cards/payouts.md) payments to projects, which ask it, wait. The one
switch turns all of this on together, and the first copy is made within the hour.

```quint
pure val payoutHoldsOn = false
pure def listReadForApproval(on: bool, readable: bool): bool = readable or not(on)
pure def listedForApproval(on: bool, listed: bool): bool = on and listed
pure def lawTheListCountsOnlyWhileOn(readable: bool, listed: bool): bool =
  listReadForApproval(true, readable) == readable and listedForApproval(true, listed) == listed
    and listReadForApproval(false, readable) and not(listedForApproval(false, listed))
pure def lawTheListDecidesNothingWhileOff(answer: HoldAnswer, readable: bool, listed: bool): bool =
  mayApproveWallet(answer, listReadForApproval(false, readable), listedForApproval(false, listed)) == mayPayAccount(answer)
    and refusesWallet(answer, listedForApproval(false, listed)) == (answer == HoldHeld)
```

### A hold is placed by an administrator, by a refused place or by a listed wallet, once for each cause

An administrator writes a reason of 10 to 500 characters. A signed-in person
whose payout wallet request is refused for their place is held for that place,
also when they were only travelling, until an owner releases them. An account
is held for a wallet on the Treasury list only when it proved that wallet by
signing with it. An address that was typed in or read from a profile holds
nobody. A proven wallet the account has since replaced still holds it, unless
an owner released that hold. While a hold is open, the same cause adds no
second one. After a release, a new refusal places a new hold.

```quint
pure val holdReasonMin = 10
pure val holdReasonMax = 500
pure def reasonAccepted(reasonLength: int): bool = reasonLength >= holdReasonMin and reasonLength <= holdReasonMax
pure def opensHold(source: HoldSource, evidence: str, holds: List[Hold]): bool =
  holds.every(h => h.released or h.source != source or h.evidence != evidence)
pure def administratorPlaces(administrator: bool, reasonLength: int, holds: List[Hold]): bool =
  administrator and reasonAccepted(reasonLength) and opensHold(ByAdministrator, "", holds)
type ListedWalletFacts = { proven: bool, current: bool, releasedBefore: bool }
pure def listedWalletHolds(wallet: ListedWalletFacts): bool = wallet.proven and (wallet.current or not(wallet.releasedBefore))
pure def lawAnUnprovenWalletHoldsNobody(wallet: ListedWalletFacts): bool = not(wallet.proven) implies not(listedWalletHolds(wallet))
pure def lawAReleaseOfAReplacedWalletStands(wallet: ListedWalletFacts): bool =
  (wallet.releasedBefore and not(wallet.current)) implies not(listedWalletHolds(wallet))
pure def lawAnyCauseLeavesTheAccountHeld(source: HoldSource, evidence: str, holds: List[Hold]): bool =
  if (opensHold(source, evidence, holds)) accountHeld(holds.append({ source: source, evidence: evidence, released: false }))
  else accountHeld(holds)
pure def lawOnlyAnAdministratorPlacesByHand(reasonLength: int, holds: List[Hold]): bool =
  not(administratorPlaces(false, reasonLength, holds))
```

### Only an owner who is a current administrator releases a hold, with a written reason, and never while its listed wallet is still the account's

The two owners are the team accounts the site already names in one place. A
release is its own record with a reason, the owner and the time. Neither a hold
nor a release is ever changed or removed. A listed wallet's hold stays while
the current list has that wallet and it is still the account's registered,
proven wallet. Once the account has registered another one, an owner may
release the hold. The listed wallet itself can never be approved.

```quint
type ReleaseRequest = { administrator: bool, owner: bool, reasonLength: int, open: bool, walletListed: bool, walletCurrent: bool }
pure def releasesHold(release: ReleaseRequest): bool =
  release.administrator and release.owner and release.open and not(release.walletListed and release.walletCurrent) and reasonAccepted(release.reasonLength)
pure def lawOnlyAnOwnerReleases(release: ReleaseRequest): bool =
  releasesHold(release) implies (release.owner and release.administrator)
pure def lawAReleaseNeedsAReason(release: ReleaseRequest): bool = releasesHold(release) implies release.reasonLength >= holdReasonMin
pure def lawAListedCurrentWalletStaysHeld(release: ReleaseRequest): bool =
  (release.walletListed and release.walletCurrent) implies not(releasesHold(release))
```

### An administrator is told by email of each new automatic hold, of an ageing list and of a payment sender that stopped reading the holds, and never which account

The hourly job counts the automatic holds placed since it last told anyone. It
sends one email with the number, so a contributor who was only travelling can
be released soon. An email that is not accepted is tried again an hour later.

The [payment sender](../settlement/payoutHoldGate.md) names its network when it
reads the holds, and the site keeps the time of that read. After three hours
without one, administrators get an email, at most one a day. It covers a sender
that is down, a wrong key and a wrong version alike. The email says that the
sender uses its last copy for up to six hours and then sends nothing. A sender that
never read the holds is told of too, once there is a hold to miss.

With each read the sender also says how many payments to held accounts it could
not withdraw within an hour, because a gas limit or the network fee is in the
way. The [wallet approver](../settlement/payoutHoldGate.md) counts its own
approvals the same way on each run. One that is mined and only waits to be final
is not counted. Administrators get an email with the sum, at most one a day. A
number older than three hours is left out, so a sender or an approver that
stopped does not repeat it.

```quint
pure def tellsOfHolds(untold: int): bool = untold > 0
pure def tellsOfStuck(withdrawalsStuck: int, toldToday: bool): bool = withdrawalsStuck > 0 and not(toldToday)
pure def lawAStuckWithdrawalIsToldOnceADay(withdrawalsStuck: int): bool = withdrawalsStuck > 0 implies (tellsOfStuck(withdrawalsStuck, false) and not(tellsOfStuck(withdrawalsStuck, true)))
pure val stuckCountSeconds = 10800
pure def countsStuck(countAge: int): bool = countAge >= 0 and countAge <= stuckCountSeconds
pure def lawAnOldCountIsLeftOut(countAge: int): bool = countAge > 10800 implies not(countsStuck(countAge))
pure val senderWarnSeconds = 10800
pure def warnsOfSender(readBefore: bool, holdOpen: bool, readAge: int): bool =
  if (readBefore) readAge < 0 or readAge > senderWarnSeconds else holdOpen
pure def lawTheEmailComesBeforeTheSenderStops(holdOpen: bool, readAge: int): bool = readAge > 21600 implies warnsOfSender(true, holdOpen, readAge)
pure def lawNoHoldGoesUntold(untold: int): bool = untold >= 1 implies tellsOfHolds(untold)
```

## Story: Keep one copy of the Treasury list

> As Slop Cash, I want one daily copy of the US Treasury list of blocked people
> and wallets, so that every payment is compared with the same list.

### A new copy replaces the old one only when it is whole and plausible

The copy comes from four files Treasury publishes together: the names, the
other names, the addresses with their countries, and the remarks that did not
fit. Each file must end with Treasury's own end mark. Every row must belong to
a listed name, and every wallet a remark mentions must be read. The copy must
hold at least 10,000 names, 10,000 other names and 500 wallets, and at least
four fifths of what the last copy held. Anything else leaves the old copy in
place. A copy is swapped in whole, so no reader sees half of one. A reader of
the names also compares their number with the one the copy was stored with, and
a list that does not match is unread.

A refused copy that has every end mark is kept as its counts and fingerprint
only. An owner sees the counts and may accept exactly that copy, for a real
change at Treasury the checks did not expect. It must still hold a name, and
the next hourly check then stores it if Treasury's files are the same.

```quint
type ListSize = { names: int, aliases: int, wallets: int }
type ListFile = { ended: bool, strays: int, unreadWallets: int, size: ListSize }
pure val leastNames = 10000
pure val leastAliases = 10000
pure val leastWallets = 500
pure def keepsFourFifths(count: int, before: int): bool = count * 5 >= before * 4
pure def copyAccepted(listFile: ListFile, lastSize: ListSize): bool =
  listFile.ended and listFile.strays == 0 and listFile.unreadWallets == 0
    and listFile.size.names >= leastNames and listFile.size.aliases >= leastAliases and listFile.size.wallets >= leastWallets
    and keepsFourFifths(listFile.size.names, lastSize.names) and keepsFourFifths(listFile.size.aliases, lastSize.aliases)
    and keepsFourFifths(listFile.size.wallets, lastSize.wallets)
pure def acceptedByOwner(listFile: ListFile, sameCopy: bool): bool = listFile.ended and listFile.size.names > 0 and sameCopy
pure def storesCopy(listFile: ListFile, lastSize: ListSize, sameCopy: bool): bool =
  copyAccepted(listFile, lastSize) or acceptedByOwner(listFile, sameCopy)
pure def namesComplete(namesRead: int, stored: ListSize): bool = namesRead > 0 and namesRead == stored.names + stored.aliases
pure def lawACutOffFileIsNeverStored(listFile: ListFile, lastSize: ListSize, sameCopy: bool): bool =
  not(listFile.ended) implies not(storesCopy(listFile, lastSize, sameCopy))
pure def lawOnlyThatVeryCopyIsAccepted(listFile: ListFile, lastSize: ListSize): bool =
  storesCopy(listFile, lastSize, false) == copyAccepted(listFile, lastSize)
pure def lawACutOffFileIsRefused(listFile: ListFile, lastSize: ListSize): bool =
  not(listFile.ended) implies not(copyAccepted(listFile, lastSize))
pure def lawAnEmptyFileIsRefused(lastSize: ListSize): bool =
  not(copyAccepted({ ended: true, strays: 0, unreadWallets: 0, size: { names: 0, aliases: 0, wallets: 0 } }, lastSize))
pure def lawAWalletThatWasNotReadRefusesTheFile(listFile: ListFile, lastSize: ListSize): bool =
  listFile.unreadWallets > 0 implies not(copyAccepted(listFile, lastSize))
```

### The list is checked each day and a copy last checked more than seven days ago counts as unread

The hourly job reads Treasury's files once the last good check is 20 hours old,
and tries again every hour until one works. When a good check finds the same
files, only the time of the check moves. After two days without one, or while
no copy exists at all, an administrator gets an email a day. After seven days
the list is unread. The Worker that copies the list is published before the
services that ask it, so a release that stops halfway never leaves approvals
waiting on a list nobody copies.

```quint
pure val listCheckSeconds = 72000
pure val listWarnSeconds = 172800
pure val listFreshSeconds = 604800
pure def checksList(copied: bool, listAge: int): bool = not(copied) or listAge < 0 or listAge >= listCheckSeconds
pure def warnsOfList(copied: bool, listAge: int): bool = not(copied) or listAge > listWarnSeconds
pure def listReadable(copied: bool, listAge: int): bool = copied and listAge >= 0 and listAge <= listFreshSeconds
pure def lawAnOldListIsUnread(copied: bool, listAge: int): bool = listAge > listFreshSeconds implies not(listReadable(copied, listAge))
pure def lawAWarningComesBeforeTheListIsUnread(copied: bool, listAge: int): bool =
  (listAge > listFreshSeconds or not(copied)) implies warnsOfList(copied, listAge)
```

### A wallet is approved for new payments only when its account and the wallet itself are both clear

A wallet on any copy is listed, however old the copy. A wallet that is not on
it is clear only while the list can be read. So an unread list stops only new
approvals: a wallet approved earlier goes on being paid unless its account is
held. An EVM address is compared without regard to letter case, and any other
address exactly.

A wallet is refused, and not only waiting, when its account is held or the
wallet is listed. An answer that could not be read refuses nothing. The
[signing service](../settlement/payoutHoldGate.md) withdraws an approval it
already signed only for a refused wallet.

A payment that goes to a wallet somebody else typed in, such as a [project's
part of kept deposits](../fees/projectPayments.md), asks about the wallet each
time. It is on hold when it is listed, or when a held account proved with a
signature that the wallet is theirs. A list or a hold that could not be read is
unread, and pays nobody.

```quint
type WalletAnswer = WalletClear | WalletListed | WalletUnread
pure def walletAnswer(readable: bool, listed: bool): WalletAnswer =
  if (listed) WalletListed else if (readable) WalletClear else WalletUnread
pure def mayApproveWallet(answer: HoldAnswer, readable: bool, listed: bool): bool =
  mayPayAccount(answer) and walletAnswer(readable, listed) == WalletClear
pure def lawAnUnreadListApprovesNoWallet(answer: HoldAnswer, listed: bool): bool = not(mayApproveWallet(answer, false, listed))
pure def lawAListedWalletIsNeverApproved(answer: HoldAnswer, readable: bool): bool = not(mayApproveWallet(answer, readable, true))
pure def lawAHeldAccountApprovesNoWallet(readable: bool, listed: bool): bool =
  not(mayApproveWallet(HoldHeld, readable, listed)) and not(mayApproveWallet(HoldUnread, readable, listed))
pure def refusesWallet(answer: HoldAnswer, listed: bool): bool = answer == HoldHeld or listed
pure def lawAnUnreadAnswerRefusesNoWallet(readable: bool): bool =
  not(refusesWallet(HoldUnread, false)) and not(mayApproveWallet(HoldUnread, readable, false))
pure def lawARefusedWalletIsNotApproved(answer: HoldAnswer, readable: bool, listed: bool): bool =
  refusesWallet(answer, listed) implies not(mayApproveWallet(answer, readable, listed))
pure def walletHold(listing: WalletAnswer, ownerRead: bool, ownerHeld: bool): HoldAnswer =
  if (listing == WalletListed or (ownerRead and ownerHeld)) HoldHeld
  else if (listing == WalletUnread or not(ownerRead)) HoldUnread
  else HoldClear
pure def lawAWalletIsPaidOnlyWhenAllWasRead(listing: WalletAnswer, ownerRead: bool, ownerHeld: bool): bool =
  mayPayAccount(walletHold(listing, ownerRead, ownerHeld)) iff (listing == WalletClear and ownerRead and not(ownerHeld))
```

### A held person sees only that the payout is on hold and whom to write to

On their own payouts page a held person reads "Your payout is on hold. Email
hello@slop.cash." The page gives no reason, and nobody else is shown it. The
[setup page](../cards/payouts.md) of a project whose payout they are behind says
the same to them alone. They
get no reminder that an award is waiting. A person whose wallet request is
refused for their place reads the same line after the message about the
place. While the hold or the list cannot be read, an approval says only that
it is waiting on Slop Cash.

```quint
type PayoutNotice = NoticeNone | NoticeOnHold | NoticeWaiting
pure def payoutNotice(answer: HoldAnswer, readable: bool, listed: bool): PayoutNotice =
  if (answer == HoldHeld or listed) NoticeOnHold
  else if (mayApproveWallet(answer, readable, listed)) NoticeNone
  else NoticeWaiting
pure def lawAnUnreadHoldIsNotCalledAHold(readable: bool): bool = payoutNotice(HoldUnread, readable, false) == NoticeWaiting
pure def lawAHeldPersonIsTold(readable: bool, listed: bool): bool = payoutNotice(HoldHeld, readable, listed) == NoticeOnHold
```

### Samples cover each cause, each answer and each edge of the list

```quint
pure val sourceValues = Set(ByAdministrator, ByBlockedPlace, ByListedWallet)
pure val evidenceValues = Set("", "IR", "wallet")
pure val holdsValues: Set[List[Hold]] = Set(List(), List({ source: ByAdministrator, evidence: "", released: false }),
  List({ source: ByAdministrator, evidence: "", released: true }),
  List({ source: ByBlockedPlace, evidence: "IR", released: true }, { source: ByListedWallet, evidence: "wallet", released: false }))
pure val answerValues = Set(HoldClear, HoldHeld, HoldUnread)
pure val reasonLengthValues = Set(0, 9, 10, 500, 501)
pure val releaseValues = tuples(Set(true, false), Set(true, false), Set(9, 10), Set(true, false), Set(true, false))
  .map(((administrator, owner, reasonLength, open, walletListed)) =>
    { administrator: administrator, owner: owner, reasonLength: reasonLength, open: open, walletListed: walletListed, walletCurrent: owner })
  .union(Set({ administrator: true, owner: true, reasonLength: 10, open: true, walletListed: true, walletCurrent: false }))
pure val walletValues = tuples(Set(true, false), Set(true, false), Set(true, false)).map(((proven, current, releasedBefore)) =>
  { proven: proven, current: current, releasedBefore: releasedBefore })
pure val readAgeValues = Set(-1, 0, 10800, 10801, 21601)
pure val namesReadValues = Set(0, 10000, 39880)
pure val untoldValues = Set(0, 1, 5)
pure val withdrawalsStuckValues = Set(0, 1, 4)
pure val countAgeValues = Set(-1, 0, 10800, 10801)
pure val lastSizeValues = Set({ names: 0, aliases: 0, wallets: 0 }, { names: 19635, aliases: 20245, wallets: 1065 },
  { names: 12000, aliases: 20245, wallets: 1065 })
pure val listFileValues = tuples(Set(true, false), Set(0, 1), Set(0, 1), lastSizeValues).map(((ended, strays, unreadWallets, held)) =>
  { ended: ended, strays: strays, unreadWallets: unreadWallets, size: held })
pure val listAgeValues = Set(-1, 0, 71999, 72000, 172800, 172801, 604800, 604801)
```
