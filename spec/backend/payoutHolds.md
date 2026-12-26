# Payout holds

Operator decision, 26 December 2026: US sanctions law stops Slop Cash from
paying some people. The [blocked places](../cards/places.md) stop a payout
wallet from being set up from there. A hold goes further: it stops every
payment to one GitHub account, including one to a wallet approved earlier,
until an owner releases it. The money stays reserved and nobody is named in
public. The [payout gate](../settlement/payoutHoldGate.md) says how each
payment path uses the hold.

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

### A hold is placed by an administrator, by a refused place or by a listed wallet, once for each cause

An administrator writes a reason of 10 to 500 characters. A signed-in person
whose payout wallet request is refused for their place is held for that place.
An account whose registered wallet is on the Treasury list is held for that
wallet, whenever the wallet was registered. While a hold is open, the same
cause adds no second one. After a release, a new refusal places a new hold.

```quint
pure val holdReasonMin = 10
pure val holdReasonMax = 500
pure def reasonAccepted(reasonLength: int): bool = reasonLength >= holdReasonMin and reasonLength <= holdReasonMax
pure def opensHold(source: HoldSource, evidence: str, holds: List[Hold]): bool =
  holds.every(h => h.released or h.source != source or h.evidence != evidence)
pure def administratorPlaces(administrator: bool, reasonLength: int, holds: List[Hold]): bool =
  administrator and reasonAccepted(reasonLength) and opensHold(ByAdministrator, "", holds)
pure def lawAnyCauseLeavesTheAccountHeld(source: HoldSource, evidence: str, holds: List[Hold]): bool =
  if (opensHold(source, evidence, holds)) accountHeld(holds.append({ source: source, evidence: evidence, released: false }))
  else accountHeld(holds)
pure def lawOnlyAnAdministratorPlacesByHand(reasonLength: int, holds: List[Hold]): bool =
  not(administratorPlaces(false, reasonLength, holds))
```

### Only an owner who is a current administrator releases a hold, with a written reason, and never while its wallet is still listed

The two owners are the team accounts the site already names in one place. A
release is its own record with a reason, the owner and the time. Neither a hold
nor a release is ever changed or removed. A listed wallet's hold stays while
the current list still has that wallet.

```quint
type ReleaseRequest = { administrator: bool, owner: bool, reasonLength: int, open: bool, walletListed: bool }
pure def releasesHold(release: ReleaseRequest): bool =
  release.administrator and release.owner and release.open and not(release.walletListed) and reasonAccepted(release.reasonLength)
pure def lawOnlyAnOwnerReleases(release: ReleaseRequest): bool =
  releasesHold(release) implies (release.owner and release.administrator)
pure def lawAReleaseNeedsAReason(release: ReleaseRequest): bool = releasesHold(release) implies release.reasonLength >= holdReasonMin
pure def lawAListedWalletStaysHeld(release: ReleaseRequest): bool = release.walletListed implies not(releasesHold(release))
```

### An administrator is told by email of each new automatic hold and of an ageing list, and never which account

The hourly job counts the automatic holds placed since it last told anyone. It
sends one email with the number, so a contributor who was only travelling can
be released soon. An email that is not accepted is tried again an hour later.

```quint
pure def tellsOfHolds(untold: int): bool = untold > 0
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
place. A copy is swapped in whole, so no reader sees half of one.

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
files, only the time of the check moves. After two days without one an
administrator gets an email a day. After seven days the list is unread.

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
    { administrator: administrator, owner: owner, reasonLength: reasonLength, open: open, walletListed: walletListed })
pure val untoldValues = Set(0, 1, 5)
pure val lastSizeValues = Set({ names: 0, aliases: 0, wallets: 0 }, { names: 19635, aliases: 20245, wallets: 1065 },
  { names: 12000, aliases: 20245, wallets: 1065 })
pure val listFileValues = tuples(Set(true, false), Set(0, 1), Set(0, 1), lastSizeValues).map(((ended, strays, unreadWallets, held)) =>
  { ended: ended, strays: strays, unreadWallets: unreadWallets, size: held })
pure val listAgeValues = Set(-1, 0, 71999, 72000, 172800, 172801, 604800, 604801)
```
