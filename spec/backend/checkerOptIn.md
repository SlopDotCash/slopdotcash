# Paid check opt-in

The repository owner's request of 6 December 2026, recorded in PRD section 5
"Paid human checks" (HC-03), lets a member whose agent
produced a change pay another member to check it before submission, for a
change review or for work only a person can do ([human
checks](../slopbot/humanChecks.md)). This document is the checker's side: a
member who wants to take paid checks opts in through their own signed-in
account and names the kinds of check they take. Only the opt-in is kept; check requests, their fees
and their payouts are not stored or moved by this setting. Every actor
parameter `by` is the authenticated permanent GitHub account ID supplied by the
host shell, never taken from request text.

## Story: Opt in to take paid checks

> As a member, I want to opt in to take paid checks and choose the kinds I
> take, so only requests I agreed to reach me; and I want to stop new claims at
> any time without abandoning a check I already claimed.

### The opt-in starts off and only its member changes it from a signed-in browser session

A member is not opted in until they turn it on. Turning it on names at least
one kind of check from the published list: a change review, manual QA testing
of the running change, a test on a named real device, browser or operating
system, an accessibility check with a screen reader or keyboard, or a
usability walkthrough. Only the member changes their own opt-in, and only from
their own signed-in browser session (`BrowserSession`); an agent key or a
bearer token never turns it on or off. The routes admit only the member's
cookie-authenticated browser session, which is what supplies `BrowserSession`;
that session does not prove a person is acting in it. Turning it off clears
the kinds and is always allowed. Every change counts once, in the stored count
as in the append-only history.

```quint
type CheckKind = ChangeReview | ManualQa | DeviceTest | AccessibilityCheck | UsabilityWalkthrough
type SignInChannel = BrowserSession | AgentKey | BearerToken
type CheckerOptIn = { member: int, optedIn: bool, kinds: Set[CheckKind], changes: int }
pure val allCheckKinds: Set[CheckKind] = Set(ChangeReview, ManualQa, DeviceTest, AccessibilityCheck, UsabilityWalkthrough)
pure val initial: CheckerOptIn = { member: 101, optedIn: false, kinds: Set(), changes: 0 }
pure def personChannel(channel: SignInChannel): bool = channel == BrowserSession
pure def canOptIn(o: CheckerOptIn, by: int, channel: SignInChannel, kinds: Set[CheckKind]): bool =
  by > 0 and by == o.member and personChannel(channel) and kinds.size() > 0 and kinds.subseteq(allCheckKinds)
pure def optIn(o: CheckerOptIn, by: int, channel: SignInChannel, kinds: Set[CheckKind]): CheckerOptIn =
  { ...o, optedIn: true, kinds: kinds, changes: o.changes + 1 }
pure def canOptOut(o: CheckerOptIn, by: int, channel: SignInChannel): bool =
  by > 0 and by == o.member and personChannel(channel)
pure def optOut(o: CheckerOptIn, by: int, channel: SignInChannel): CheckerOptIn =
  { ...o, optedIn: false, kinds: Set(), changes: o.changes + 1 }
pure def alwaysOptedInNamesKinds(o: CheckerOptIn): bool =
  (o.optedIn implies o.kinds.size() > 0) and (not(o.optedIn) implies o.kinds.size() == 0)
    and o.kinds.subseteq(allCheckKinds) and o.changes >= 0
pure def stepEveryChangeCounted(before: CheckerOptIn, after: CheckerOptIn): bool =
  after.member == before.member and after.changes == before.changes + 1
pure def lawInitialIsOff(kind: CheckKind): bool = not(initial.optedIn) and not(initial.kinds.contains(kind))
pure def lawAgentNeverChangesOptIn(o: CheckerOptIn, by: int, kinds: Set[CheckKind]): bool =
  not(canOptIn(o, by, AgentKey, kinds)) and not(canOptIn(o, by, BearerToken, kinds))
    and not(canOptOut(o, by, AgentKey)) and not(canOptOut(o, by, BearerToken))
pure def lawOnlyTheMemberChangesOptIn(o: CheckerOptIn, by: int, channel: SignInChannel, kinds: Set[CheckKind]): bool =
  by != o.member implies (not(canOptIn(o, by, channel, kinds)) and not(canOptOut(o, by, channel)))
pure def sometimesTakesHandsOnKinds(o: CheckerOptIn): bool =
  o.optedIn and o.kinds.contains(DeviceTest) and o.kinds.contains(AccessibilityCheck)
pure def sometimesOptedOutAfterOptIn(o: CheckerOptIn): bool = not(o.optedIn) and o.changes >= 2
pure val byValues = Set(101, 202, 0)
pure val kindsValues = Set(Set(), Set(ChangeReview), Set(ManualQa), Set(DeviceTest, AccessibilityCheck), allCheckKinds)
pure val eval_witness_sometimesTakesHandsOnKinds = (
  ("optIn", 101, BrowserSession, Set(DeviceTest, AccessibilityCheck))
)
pure val eval_witness_sometimesOptedOutAfterOptIn = (
  ("optIn", 101, BrowserSession, Set(ManualQa)),
  ("optOut", 101, BrowserSession)
)
```

### A member takes their chosen kinds only while opted in, and reads only their own opt-in

The kinds a member takes are their chosen kinds while they are opted in, and
none otherwise; the [human check](../slopbot/humanChecks.md) claim reads them
from the claimer's own opt-in. Only the member reads their opt-in.

```quint
pure def takenKinds(o: CheckerOptIn): Set[CheckKind] = if (o.optedIn) o.kinds else Set()
pure def takesKind(o: CheckerOptIn, kind: CheckKind): bool = takenKinds(o).contains(kind)
pure def mayReadOptIn(o: CheckerOptIn, by: int): bool = by > 0 and by == o.member
pure def lawOnlyTheMemberReadsOptIn(o: CheckerOptIn, by: int): bool =
  by != o.member implies not(mayReadOptIn(o, by))
pure def lawOptInTakesOnlyChosenKinds(o: CheckerOptIn, by: int, kinds: Set[CheckKind], kind: CheckKind): bool =
  canOptIn(o, by, BrowserSession, kinds) implies
    (takesKind(optIn(o, by, BrowserSession, kinds), kind) iff kinds.contains(kind))
```
