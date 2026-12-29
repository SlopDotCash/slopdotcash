# Card gate

Operator decision, 23 December 2026: a maintainer of a public repository
that has no Slop project may ask new contributors to save a card before a
maintainer reviews their work. A merged pull request costs nothing. One a
maintainer rejects costs $5, after a three-day notice. The
[submission fee gate](./submissionFeeGate.md) stays the gate of a registered
project with an older setting and is unchanged by this one, and a direct installation is enough: no
[Marketplace](./marketplace.md) plan is needed.

Slopbot owns GitHub: it asks, labels, closes, and records who rejected what in
`card_repositories`, `card_trusted`, `card_asks` and `card_rejections`. The
card service is a separate Worker that alone holds the payment key and writes
`card_holders` and `card_charges`. They meet only in those tables. Slopbot
never charges, and the card service charges only a rejection confirmed under
fifteen minutes ago whose ask carries a comment and was made in its own mode.

Operator decision, 23 December 2026: Slopbot's advisory review runs once a
contributor's card is saved, inside the limits every review has.

Operator decision, 24 December 2026: a rejection costs $5, up from $2, and a
project that opted in gets a [share](../cards/shares.md) of it.

Operator decision, 28 December 2026: there is one fee of $5 for every project.
A project listed on Slop Cash that turns on the
[fixed fee](../backend/submissionFeeSettings.md) uses this gate too, once that
fee is switched on. Until then, and for a listed project whose setting is an
older one, the submission fee gate stays the only one.

Operator decision, 24 December 2026: a refundable
[deposit](./cardDeposits.md) may stand in for the card on one pull request.
Below, a card counts as saved for a pull request, and its author as holding one
there, while its deposit is paid and undecided. Its notice lasts seven days.

`CARD_MODE` is `off`, `record`, `test`, `live` or `paused`, and any other value is off.
When it is off Slopbot reads and writes none of these tables and queues no
card job. In record mode it notes what it would ask and what it would confirm,
and writes nothing to GitHub. An ask belongs to the mode that made it: a
recorded ask has no close time and no comment, and only record mode acts on
it; test and live act only on an ask made in their own mode. Each ask's row names its
mode, and asks of another mode do not count toward a person's five.

`paused` is the emergency stop. Slopbot then asks for nothing, closes nothing,
saves nothing and confirms nothing. Waive and trust still work as they do live,
and a merge is still recorded, so whatever was charged can go back. A close
without a merge that arrives meanwhile is not read again later, so it costs
nothing.

## Story: Ask a new contributor to save a card, and record what a maintainer decided

> As a maintainer who does not want to deal with strangers' junk, I want
> Slopbot to ask a new contributor to save a card before I look, to close the
> pull request after a day without one, and to charge only for work I reject,
> after a notice I can waive.

### The gate runs only on an enabled public repository with no Slop project

Turning the gate on needs write access to the repository, and a repository the
[card service](../cards/charges.md) serves: in test mode, and in live mode while
`CARD_PILOT_REPOSITORIES` is set, only the ones it names, and none while cards
are off or paused. The repository must
be public, covered by an active installation that includes this repository,
owned by an unrestricted account, and neither registered as a Slop project under its permanent ID or
path nor enrolled for the gate-only deposit. A registered project cannot turn
the gate on here. Its owner does that with the project's fee setting. An
[unlisted record](../security/privateReports.md) is not a registered project.
While the fixed fee is switched on and the setting has it, the gate runs on each of the
project's repositories, from the moment Slopbot first sees that setting there,
within minutes, so no pull request opened earlier is asked by both gates. It
stops when the setting no longer has it. Each job reads these again, so a
repository that turns the gate off, removes Slopbot, goes private or registers
a project without the fixed fee stops being asked and nothing more is confirmed there. So does one that
leaves the list the card service serves. A list that cannot be read stops
everything, as off does. A public
repository can be read without Slopbot, so each job asks GitHub which
installation covers this repository; one that Slopbot was removed from is not
covered by an installation that stays on others. Turning the gate off ends
every rejection that has not been charged, also one whose charge is being sent.

```quint
type CardMode = CardOff | CardRecord | CardTest | CardLive | CardPaused
type Fact = FactYes | FactNo | FactUnknown
type CardRepository = { registered: bool, flatFee: bool, depositGate: bool, installed: bool, publicRepo: bool,
  ownerRestricted: bool }
type EnableOutcome = Enabled | NoWriteAccess | AccessUnread | NotOffered | HasProject | NotEligible
pure def gateRuns(mode: CardMode): bool = mode != CardOff and mode != CardPaused
pure def commandMode(mode: CardMode): CardMode = if (mode == CardPaused) CardLive else mode
pure def repositoryServed(mode: CardMode, listed: int, named: bool): bool =
  if (not(gateRuns(mode))) false
  else if (mode == CardTest or listed > 0) named
  else true
pure def cardEligible(repo: CardRepository): bool =
  (repo.registered implies repo.flatFee) and not(repo.depositGate) and repo.installed and repo.publicRepo and not(repo.ownerRestricted)
pure def cardAuthorized(mode: CardMode, offered: bool, turnedOn: bool, repo: CardRepository): bool =
  gateRuns(mode) and offered and turnedOn and cardEligible(repo)
pure def enableOutcome(access: Fact, offered: bool, repo: CardRepository): EnableOutcome =
  if (access == FactUnknown) AccessUnread
  else if (access == FactNo) NoWriteAccess
  else if (not(offered)) NotOffered
  else if (repo.registered or repo.depositGate) HasProject
  else if (not(cardEligible(repo))) NotEligible
  else Enabled
pure def lawOffAuthorizesNothing(offered: bool, turnedOn: bool, repo: CardRepository): bool = not(cardAuthorized(CardOff, offered, turnedOn, repo))
pure def lawPausedAuthorizesNothing(offered: bool, turnedOn: bool, repo: CardRepository): bool = not(cardAuthorized(CardPaused, offered, turnedOn, repo))
pure def lawARepositoryOffTheListStops(mode: CardMode, turnedOn: bool, repo: CardRepository): bool = not(cardAuthorized(mode, false, turnedOn, repo))
pure def lawEnablingNeedsWriteAccess(access: Fact, offered: bool, repo: CardRepository): bool =
  enableOutcome(access, offered, repo) == Enabled implies (access == FactYes and offered and cardEligible(repo))
pure def lawAProjectUsesCardsOnlyOnTheFixedFee(mode: CardMode, offered: bool, turnedOn: bool, repo: CardRepository): bool =
  (repo.registered and not(repo.flatFee)) implies not(cardAuthorized(mode, offered, turnedOn, repo))
pure def lawAProjectIsNeverTurnedOnHere(access: Fact, offered: bool, repo: CardRepository): bool =
  repo.registered implies enableOutcome(access, offered, repo) != Enabled
pure def lawAPrivateRepositoryNeverUsesCards(mode: CardMode, offered: bool, turnedOn: bool, repo: CardRepository): bool =
  not(repo.publicRepo) implies not(cardAuthorized(mode, offered, turnedOn, repo))
```

### Only a new contributor's new pull request is asked, and at most five undecided ones a person

Never asked: bots, people with write access, organization members, people on
the repository's trusted list, and anyone with a merged pull request there. On a
listed project the owner's [setting](../backend/submissionFeeSettings.md) can ask
everyone outside the team, and then an earlier merge there excuses nobody. When
GitHub cannot say, nobody is asked. A draft is asked once it is ready.
Only a pull request opened after the gate was turned on is asked.

The ask is one comment and the label `slopbot:card-needed`. A contributor whose
card is already saved gets the comment and `slopbot:card-saved` at once. An ask
is claimed by its row before anything is written, and a failed write removes
the claim, so the retry finds the comment by its marker and the App's own
account and never posts two. A refusal keeps its claim, because the pull request
may already be closed; ten minutes later the check either finishes its comment
or, when the close never happened, starts over. A person's undecided pull requests are the ones
asked or carded in the last 30 days, over every repository. A sixth is closed
with a comment, and reopened once one of the others is decided and a card is
saved. One that answers work the project invited, or whose answer cannot be
read, is left open and unasked instead, until one of the others is decided.

The comment names the price, and the ask keeps it: every later comment on that
pull request names the same one, and an ask made at $2 stays at $2. A rejection
costs the lower of the ask's price and the price in the terms the contributor
accepted, so nobody pays more than they were shown.

A contributor whose saved card was accepted at $2 is asked at $2, because that
is what the card would be charged. The ask stays at $2 when they replace the
card later, and their next one is asked at the price they accepted then.

```quint
type Standing = Newcomer | Excused | StandingUnknown
type AuthorFacts = { bot: bool, trusted: bool, insider: Fact, mergedBefore: Fact }
pure def mergeExcuses(everyone: bool, mergedBefore: Fact): Fact = if (everyone) FactNo else mergedBefore
pure def lawAskingEveryoneReadsNoMerge(mergedBefore: Fact): bool = mergeExcuses(true, mergedBefore) == FactNo
pure def lawAskingNewPeopleKeepsTheirMerges(mergedBefore: Fact): bool = mergeExcuses(false, mergedBefore) == mergedBefore
type AskState = NoAsk | Asked | Carded | ClosedForCard | Settled
type AskView = { state: AskState, mode: CardMode, askedAt: int, closeAt: int }
type AskFacts = { mode: CardMode, authorized: bool, enabledSince: int, openedAt: int, draft: bool,
  standing: Standing, holder: bool, undecided: int, waived: bool, reopenedByAuthor: bool, invited: bool, now: int }
type OpenStep = LeaveOpen | RecordAsk | AskForCard | NoteSavedCard | RefuseOverLimit | MarkCarded | TakeAskBack
  | CloseWithoutCard | WaitAnotherDay | AskAgain | AskCardAgain
pure val daySeconds = 86400
pure val cardCloseSeconds = 86400
pure val noticeSeconds = 259200
pure val depositNoticeSeconds = 604800
pure val undecidedSeconds = 2592000
pure val recheckSeconds = 3600
pure val claimSeconds = 600
pure val undecidedLimit = 5
pure val rejectionCents = 500
pure val oldRejectionCents = 200
pure def chargeCents(askCents: int, termsCents: int): int = if (askCents < termsCents) askCents else termsCents
pure def lawNeverMoreThanTheCommentSaid(askCents: int, termsCents: int): bool = chargeCents(askCents, termsCents) <= askCents
pure def lawNeverMoreThanTheTermsSaid(askCents: int, termsCents: int): bool = chargeCents(askCents, termsCents) <= termsCents
pure def askCents(holder: bool, acceptedCents: int): int = if (holder and acceptedCents == oldRejectionCents) oldRejectionCents else rejectionCents
pure def lawASavedCardIsChargedWhatItsAskSays(acceptedCents: int): bool =
  (acceptedCents == oldRejectionCents or acceptedCents == rejectionCents) implies chargeCents(askCents(true, acceptedCents), acceptedCents) == askCents(true, acceptedCents)
pure def standingOf(author: AuthorFacts): Standing =
  if (author.bot or author.trusted or author.insider == FactYes or author.mergedBefore == FactYes) Excused
  else if (author.insider == FactUnknown or author.mergedBefore == FactUnknown) StandingUnknown
  else Newcomer
pure def belongsTo(mode: CardMode, ask: AskView): bool =
  gateRuns(mode) and ask.mode == mode
pure def stillUndecided(ask: AskView, now: int): bool = now < ask.askedAt + undecidedSeconds
pure def asksFor(facts: AskFacts): bool =
  gateRuns(facts.mode) and facts.authorized and not(facts.draft) and not(facts.waived) and facts.standing == Newcomer
    and facts.enabledSince > 0 and facts.openedAt > facts.enabledSince
pure def firstStep(facts: AskFacts): OpenStep =
  if (not(asksFor(facts))) LeaveOpen
  else if (facts.undecided >= undecidedLimit) (if (facts.mode == CardRecord or facts.invited) LeaveOpen else RefuseOverLimit)
  else if (facts.mode == CardRecord) RecordAsk
  else if (facts.holder) NoteSavedCard
  else AskForCard
pure def resumeStep(ask: AskView, facts: AskFacts): OpenStep =
  if (not(asksFor(facts)) or not(stillUndecided(ask, facts.now)) or facts.undecided >= undecidedLimit) LeaveOpen
  else if (facts.mode == CardRecord or facts.holder) MarkCarded
  else if (facts.reopenedByAuthor) AskAgain
  else LeaveOpen
```

### An ask without a card closes the pull request once, a day later, and a saved card lifts it

The comment gives 24 hours. After that Slopbot closes the pull request, once: it
moves the row to closed before it asks GitHub to close, and a maintainer's
reopen is never undone. Saving a card at any time in the 30 days changes the
label, and reopens the pull request when Slopbot was the one that closed it. A
maintainer's own close stands. A pull request its author closed and reopened
without a card keeps its first close time. An ask that stops applying, because
the author became trusted or a member, a maintainer waived it or the gate was
turned off, is taken back. So is an ask older than the gate's last turning on:
it is never closed as overdue. A pull request in the asked state that Slopbot
closed is one whose answer was lost, so it counts as closed for want of a card
and a saved card reopens it. One closed for want of a card is reopened when
its author was excused or a maintainer waived it.

A listed project can invite work with the label `slop-wanted`. A pull request
that answers it, as the [submission fee gate](./submissionFeeGate.md) reads that,
is asked like any other but is not closed for want of a card, and neither is one
whose answer cannot be read. Slopbot looks again a day later.

A saved card has to stay saved. When a person removes their card, or it stops
working, each of their pull requests that is still undecided is asked again
within minutes, draft or not: a new 24 hours, the first comment and the first
label. An author who no longer needs a card is let off instead. In record mode
there is no card to lose.

```quint
pure def olderThanGate(facts: AskFacts): bool = facts.openedAt <= facts.enabledSince
pure def cardedStep(ask: AskView, facts: AskFacts): OpenStep =
  if (facts.mode == CardRecord or facts.holder or not(stillUndecided(ask, facts.now))) LeaveOpen
  else if (not(facts.authorized) or facts.standing == Excused or facts.waived or olderThanGate(facts)) TakeAskBack
  else if (facts.standing == Newcomer) AskCardAgain
  else LeaveOpen
pure def openStep(ask: AskView, facts: AskFacts): OpenStep =
  if (not(gateRuns(facts.mode))) LeaveOpen
  else if (ask.state == NoAsk) firstStep(facts)
  else if (not(belongsTo(facts.mode, ask))) LeaveOpen
  else if (ask.state == Carded) cardedStep(ask, facts)
  else if (ask.state == Settled) resumeStep(ask, facts)
  else if (not(facts.authorized) or facts.standing == Excused or facts.waived or olderThanGate(facts)) TakeAskBack
  else if (facts.holder and facts.undecided < undecidedLimit and stillUndecided(ask, facts.now)) MarkCarded
  else if (ask.state == Asked and facts.now >= ask.closeAt) (if (facts.invited) WaitAnotherDay else CloseWithoutCard)
  else LeaveOpen
pure def lawInvitedWorkIsNotClosedForACard(ask: AskView, facts: AskFacts): bool = facts.invited implies not(Set(CloseWithoutCard, RefuseOverLimit).contains(openStep(ask, facts)))
pure def lawOnlyANewcomerIsAsked(ask: AskView, facts: AskFacts): bool =
  Set(RecordAsk, AskForCard, NoteSavedCard, RefuseOverLimit, AskAgain).contains(openStep(ask, facts)) implies
    (facts.authorized and facts.standing == Newcomer and not(facts.draft) and not(facts.waived) and facts.openedAt > facts.enabledSince)
pure def lawOffChangesNothing(ask: AskView, facts: AskFacts): bool = not(gateRuns(facts.mode)) implies openStep(ask, facts) == LeaveOpen
pure def lawRecordWritesNothingToGithub(ask: AskView, facts: AskFacts): bool =
  facts.mode == CardRecord implies Set(LeaveOpen, RecordAsk, MarkCarded, TakeAskBack, CloseWithoutCard, WaitAnotherDay).contains(openStep(ask, facts))
pure def lawTheSixthIsRefused(ask: AskView, facts: AskFacts): bool =
  facts.undecided >= undecidedLimit implies
    not(Set(RecordAsk, AskForCard, NoteSavedCard, MarkCarded, AskAgain).contains(openStep(ask, facts)))
pure def lawASavedCardIsNotAskedForAgain(ask: AskView, facts: AskFacts): bool =
  (ask.state == Carded and facts.holder) implies openStep(ask, facts) == LeaveOpen
pure def lawALostCardIsAskedForAgain(ask: AskView, facts: AskFacts): bool =
  openStep(ask, facts) == AskCardAgain implies
    (ask.state == Carded and not(facts.holder) and facts.authorized and facts.standing == Newcomer and not(facts.waived))
pure def lawClosesOnlyAStandingAskAfterADay(ask: AskView, facts: AskFacts): bool =
  openStep(ask, facts) == CloseWithoutCard implies (ask.state == Asked and facts.now >= ask.closeAt and not(facts.waived) and facts.openedAt > facts.enabledSince)
pure def lawAReopenAfterTheCloseStands(ask: AskView, facts: AskFacts): bool =
  ask.state == ClosedForCard implies openStep(ask, facts) != CloseWithoutCard
pure def lawUnknownStandingIsNotAsked(author: AuthorFacts): bool =
  standingOf(author) == Newcomer implies
    (author.insider == FactNo and author.mergedBefore == FactNo and not(author.bot) and not(author.trusted))
```

### A saved card brings the advisory review, and the review changes nothing else

A pull request whose ask is carded, whose author still has a working card and
which is open and ready is reviewed in the test and live modes: once its card is
saved, and again for a later push, a reopen or a draft made ready. The review is
the one a repository without a project already has. It takes the same bounded
input as untrusted text, the same [monthly cap](./reviewCap.md), claim and
provider limits, and an item reviewed at its revision and policy is not reviewed
again. Everything that authorizes it is read again before each model call and
before the comment is written.

Nobody without an ask is reviewed here: with no project and no deposit, no other
rule reviews an author the gate excuses. A carded author who gained write access
or membership is reviewed only when the repository's own Slopbot settings ask for
that. The comment is Slopbot's one review comment. It names no category, says it
is advisory, offers no appeal, since only a project has them, and links nowhere.
The review never closes, labels, penalizes, scores or sizes the pull request.

```quint
type ReviewFacts = { mode: CardMode, authorized: bool, holder: bool, sameAuthor: bool, open: bool, draft: bool }
pure def reviewsCarded(ask: AskView, view: ReviewFacts): bool =
  view.mode != CardRecord and belongsTo(view.mode, ask) and ask.state == Carded and view.authorized and view.holder and view.sameAuthor
    and view.open and not(view.draft)
pure def lawNoCardNoReview(ask: AskView, view: ReviewFacts): bool =
  (ask.state != Carded or not(view.holder)) implies not(reviewsCarded(ask, view))
pure def lawOffAndRecordReviewNothing(ask: AskView, view: ReviewFacts): bool =
  Set(CardOff, CardRecord, CardPaused).contains(view.mode) implies not(reviewsCarded(ask, view))
pure def lawOnlyAnAuthorizedOpenPullIsReviewed(ask: AskView, view: ReviewFacts): bool =
  reviewsCarded(ask, view) implies (view.authorized and view.open and not(view.draft))
```

### A close counts as a rejection only when someone with write access closed carded work that did not land

The closer is the account GitHub names, by permanent ID. When a base branch is
deleted GitHub closes every pull request into it in the deleter's name, so a
close within a minute of its base branch's deletion rejects nothing. Slopbot
itself, any other bot, a GitHub App acting for a person, the author, and an
account without write access reject nothing. A person's close needs its event
in the timeline, the latest close and within a minute of the time on the pull
request; without one the closer is unknown. An author who has meanwhile become
trusted or a member, or had another pull request merged here, owes nothing. A
close more than 30 days after the ask is too late to charge and is recorded as
expired.

Work that reached the repository another way is recorded as landed: its last
commit is already in the base or default branch, a commit closed the pull
request, a commit in this repository names it on any branch, or the base or
default branch holds a commit since it was opened that GitHub links to the
author's account, or that credits the author's own GitHub noreply address as
co-author. A commit credited by an email or name alone counts only when it also
has the first line of the pull request's title, as it was at the close, or of
one of its commits. When GitHub links a commit to another account its writer's
name and email count for nothing, and only its co-author lines are read. A
commit in a fork proves nothing, and a reference that does not say which
repository it is in leaves the answer unknown. A rewritten version that names
nobody cannot be seen, so the notice asks the maintainer to waive it.

The closer and the author's standing are read first, and whether the work landed
only when both could still charge. A list too long to read whole, over a
thousand entries or 8 MiB a page, is recorded as unclear at once and never
charged. A rate limit is no answer: the check stops, the installation is paused
as for any job, and the check runs again later.

When GitHub cannot name the closer, their access or whether the work landed,
the rejection is kept pending with no closer and read again later. Slopbot
closes nothing whose card is saved, so a carded pull request closed by Slopbot
is an interrupted reopen, and is reopened. The
notice is one comment naming the day of the charge, at least three days after
the comment, or seven when a deposit is held. A pull request nobody saved a
card for or paid a deposit for owes nothing.

Work a listed project invited with `slop-wanted` costs nothing when it is closed,
because another answer may simply have been chosen. A maintainer can still keep
the fee for one that was no real try: the label `slop-keep-fee`, added within
seven days of the close, makes the close count like any other. Until those days
are over nothing is said, and without the label the rejection ends unclear. An
answer that cannot be read waits the same way and never charges.

```quint
type Closer = CloserUnknown | CloserSlopbot | CloserBot | CloserAuthor | CloserMaintainer | CloserOther
type CloserFacts = { id: int, appId: int, authorId: int, bot: bool, viaApp: bool, baseDeleted: bool, access: Fact }
type Invitation = NoInvitation | WasInvited | InvitationUnread
type Wanted = WantedNone | WantedKept | WantedWaiting | WantedReturns
type CloseFacts = { merged: bool, closer: Closer, landed: Fact, tooLong: bool, closedAt: int, wanted: Wanted }
type ClosedStep = LeaveClosed | ReopenCarded | ReopenFree | SettleOnly | RecordLate | RecordLanded | RecordUnclear
  | HoldUnidentified | GiveNotice | KeepClosed
pure val keepMarkSeconds = 604800
pure def wantedOf(invitation: Invitation, keptAt: int, closedAt: int, now: int): Wanted =
  if (invitation == NoInvitation) WantedNone
  else if (invitation == InvitationUnread) WantedWaiting
  else if (keptAt > 0 and keptAt < closedAt + keepMarkSeconds) WantedKept
  else if (now < closedAt + keepMarkSeconds) WantedWaiting
  else WantedReturns
pure def wantedMayCost(wanted: Wanted): bool = wanted == WantedNone or wanted == WantedKept
pure def lawInvitedWorkCostsOnlyWhenKept(invitation: Invitation, keptAt: int, closedAt: int, now: int): bool =
  (invitation != NoInvitation and wantedMayCost(wantedOf(invitation, keptAt, closedAt, now))) implies
    (invitation == WasInvited and keptAt > 0 and keptAt < closedAt + keepMarkSeconds)
pure def closerOf(who: CloserFacts): Closer =
  if (who.id <= 0) CloserUnknown
  else if (who.id == who.appId) CloserSlopbot
  else if (who.id == who.authorId) CloserAuthor
  else if (who.bot or who.viaApp or who.baseDeleted) CloserBot
  else if (who.access == FactYes) CloserMaintainer
  else if (who.access == FactNo) CloserOther
  else CloserUnknown
pure def rejects(closer: Closer): bool = closer == CloserMaintainer
pure def closedForCard(ask: AskView, closed: CloseFacts): bool =
  ask.state == ClosedForCard or (ask.state == Asked and closed.closer == CloserSlopbot)
pure def closedStep(ask: AskView, closed: CloseFacts, facts: AskFacts): ClosedStep =
  if (not(belongsTo(facts.mode, ask)) or ask.state == NoAsk or ask.state == Settled) LeaveClosed
  else if (closed.merged) SettleOnly
  else if (closedForCard(ask, closed))
    (if (closed.closer == CloserSlopbot)
      (if (not(facts.authorized)) LeaveClosed
       else if (facts.waived or facts.standing == Excused) ReopenFree
       else if (facts.holder and facts.undecided < undecidedLimit and stillUndecided(ask, facts.now)) ReopenCarded
       else if (ask.state == Asked) KeepClosed
       else LeaveClosed)
     else if (closed.closer == CloserUnknown) LeaveClosed
     else SettleOnly)
  else if (ask.state == Asked) (if (closed.closer == CloserUnknown) LeaveClosed else SettleOnly)
  else if (not(facts.authorized) or facts.waived or facts.standing == Excused) SettleOnly
  else if (closed.closer == CloserSlopbot and facts.mode != CardRecord) ReopenCarded
  else if (closed.closer != CloserUnknown and not(rejects(closed.closer))) SettleOnly
  else if (closed.closedAt >= ask.askedAt + undecidedSeconds) RecordLate
  else if (closed.landed == FactYes) RecordLanded
  else if (closed.tooLong) RecordUnclear
  else if (closed.wanted == WantedReturns) RecordUnclear
  else if (closed.closer == CloserUnknown or closed.landed == FactUnknown or not(wantedMayCost(closed.wanted))) HoldUnidentified
  else GiveNotice
pure def lawInvitedWorkGetsNoNoticeUnlessKept(ask: AskView, closed: CloseFacts, facts: AskFacts): bool =
  closedStep(ask, closed, facts) == GiveNotice implies wantedMayCost(closed.wanted)
pure def readsLanding(closer: Closer, authorized: bool, waived: bool, standing: Standing): bool =
  rejects(closer) and authorized and not(waived) and standing != Excused
pure def lawOnlyAMaintainersCloseGivesNotice(ask: AskView, closed: CloseFacts, facts: AskFacts): bool =
  closedStep(ask, closed, facts) == GiveNotice implies
    (closed.closer == CloserMaintainer and not(closed.merged) and closed.landed == FactNo and not(closed.tooLong) and facts.authorized
      and not(facts.waived) and facts.standing != Excused and ask.state == Carded and closed.closedAt < ask.askedAt + undecidedSeconds)
pure def lawNoCardOwesNothing(ask: AskView, closed: CloseFacts, facts: AskFacts): bool =
  ask.state != Carded implies
    not(Set(GiveNotice, HoldUnidentified, RecordLate, RecordLanded, RecordUnclear).contains(closedStep(ask, closed, facts)))
pure def lawAMaintainersCloseIsNotReopened(ask: AskView, closed: CloseFacts, facts: AskFacts): bool =
  closedStep(ask, closed, facts) == ReopenCarded implies (closed.closer == CloserSlopbot and facts.authorized and not(facts.waived))
pure def lawMissingAccessIsNotAMaintainer(who: CloserFacts): bool = who.access != FactYes implies closerOf(who) != CloserMaintainer
pure def lawAnAppNeverRejects(who: CloserFacts): bool = (who.bot or who.viaApp) implies closerOf(who) != CloserMaintainer
pure def lawADeletedBaseBranchNeverRejects(who: CloserFacts): bool = who.baseDeleted implies closerOf(who) != CloserMaintainer
```

### A rejection is confirmed from a fresh read after its notice, and every doubt ends or delays it

Once the notice ends Slopbot reads GitHub again and confirms only when the
pull request is still closed at the same time, unmerged and not landed, its
author's account is the same and still new here, the closer still has write
access, the repository still uses the gate and no comment or review on the
pull request waives it. A `/slopbot waive` found in a comment or a review's
text, from an account with write access, counts even when its webhook was
lost; comments or reviews that cannot be read hold the rejection. A list too
long to read whole ends it unclear. Work the project invited is read again too: it
waits for the maintainer's label and ends unclear without it. An incomplete search for earlier merges is
no answer. An author who became trusted or a member, or had another pull
request merged here, ends it unclear, and trusting an account ends its
uncharged rejections at once, also one whose charge is being sent. A confirmation is good for fifteen minutes, so a
reopen whose webhook was lost is charged only in that time. Until the card
service has recorded a charge, a confirmed rejection, like one with a missing
answer, is read again every six hours for two days and then once a day. A
rejection whose author has no working card when its notice ends, or at any later
look, ends expired and is never charged, so a card saved afterwards pays
nothing for it. Thirty days after the close an unanswered rejection ends
unclear, and one that was confirmed but never charged ends expired.

Queueing a check moves its next look an hour on, so a read that always fails
is tried once an hour, not on every run, and the check proves by that time
that it still holds the turn. An uncharged rejection that no check could
finish within a day of the thirty is ended by the five-minute run itself. A
pull request that was reopened ends the notice, also while its charge is being
sent: a charge Stripe has not made is then dropped, and one it has made goes
back. A charge that was already paid stands. Closing the pull request again starts a
new notice, unless that close comes 30 days or more after the ask, which ends
expired. Once a notice no longer applies its comment is rewritten so it names
no charge date. A repository that lost Slopbot or turned the gate off, and an
author whose account is gone, end unclear. Reads use the permanent repository
ID, so a rename changes nothing; the new name is kept only while the
repository is public. A later merge marks it landed, even after a
charge.

```quint
type Rejection = { askedAt: int, noticed: bool, closedAt: int, noticeEnds: int, confirmed: bool }
type RecheckFacts = { readable: bool, authorized: bool, sameAuthor: bool, standing: Standing, waived: Fact, open: bool,
  merged: bool, closer: Closer, landed: Fact, tooLong: bool, closedAt: int, holder: bool, wanted: Wanted, now: int }
type RecheckStep = LookAgain | RestartNotice | EndReopened | EndLanded | EndWaived | EndUnclear | EndExpired
  | ConfirmRejection
pure val confirmationSeconds = 900
pure val soonSeconds = 172800
pure val soonLookSeconds = 21600
pure val strandedSeconds = 2678400
pure def lapsed(rejection: Rejection, holder: bool, now: int): bool = rejection.noticed and now >= rejection.noticeEnds and not(holder)
pure def recheckStep(rejection: Rejection, seen: RecheckFacts): RecheckStep =
  val over = seen.now >= rejection.closedAt + undecidedSeconds
  if (not(seen.readable)) (if (over) EndUnclear else if (lapsed(rejection, seen.holder, seen.now)) EndExpired else LookAgain)
  else if (seen.merged) EndLanded
  else if (seen.waived == FactYes) EndWaived
  else if (not(seen.authorized) or not(seen.sameAuthor) or seen.standing == Excused) EndUnclear
  else if (seen.open) EndReopened
  else if (seen.closer != CloserUnknown and not(rejects(seen.closer))) EndUnclear
  else if (seen.landed == FactYes) EndLanded
  else if (seen.tooLong) EndUnclear
  else if (seen.closedAt >= rejection.askedAt + undecidedSeconds) EndExpired
  else if (over) (if (rejection.confirmed) EndExpired else EndUnclear)
  else if (lapsed(rejection, seen.holder, seen.now) and seen.closedAt == rejection.closedAt) EndExpired
  else if (seen.wanted == WantedReturns) EndUnclear
  else if (seen.closer == CloserUnknown or seen.landed == FactUnknown or not(wantedMayCost(seen.wanted))) LookAgain
  else if (not(rejection.noticed) or seen.closedAt != rejection.closedAt) RestartNotice
  else if (seen.now < rejection.noticeEnds or seen.standing == StandingUnknown or seen.waived == FactUnknown) LookAgain
  else ConfirmRejection
pure def noticeEnd(now: int, deposit: bool): int = now + (if (deposit) depositNoticeSeconds else noticeSeconds)
pure def nextRecheck(closedAt: int, noticed: bool, now: int): int =
  val from = if (noticed) closedAt + noticeSeconds else closedAt
  val waited = if (now > from) now - from else 0
  val apart = if (waited < soonSeconds) soonLookSeconds else daySeconds
  from + (waited / apart + 1) * apart
pure def lawTheNextLookIsLaterAndWithinADay(rejection: Rejection, now: int): bool =
  val look = nextRecheck(rejection.closedAt, rejection.noticed, now)
  now >= rejection.closedAt + noticeSeconds implies (look > now and look <= now + daySeconds)
pure def lawAListTooLongNeverConfirms(rejection: Rejection, seen: RecheckFacts): bool =
  seen.tooLong implies recheckStep(rejection, seen) != ConfirmRejection
pure def lawConfirmsOnlyACertainRejection(rejection: Rejection, seen: RecheckFacts): bool =
  recheckStep(rejection, seen) == ConfirmRejection implies
    (seen.readable and seen.authorized and seen.sameAuthor and not(seen.open) and not(seen.merged) and seen.closer == CloserMaintainer
      and seen.landed == FactNo and rejection.noticed and seen.closedAt == rejection.closedAt and seen.now >= rejection.noticeEnds
      and seen.now < rejection.closedAt + undecidedSeconds and seen.closedAt < rejection.askedAt + undecidedSeconds
      and seen.standing == Newcomer and seen.waived == FactNo)
pure def lawInvitedWorkIsConfirmedOnlyWhenKept(rejection: Rejection, seen: RecheckFacts): bool =
  recheckStep(rejection, seen) == ConfirmRejection implies wantedMayCost(seen.wanted)
pure def lawNoCardAtTheEndIsNeverCharged(rejection: Rejection, seen: RecheckFacts): bool =
  not(seen.holder) implies recheckStep(rejection, seen) != ConfirmRejection
pure def lawAMissingAnswerNeverConfirms(rejection: Rejection, seen: RecheckFacts): bool =
  (not(seen.readable) or seen.closer == CloserUnknown or seen.landed == FactUnknown or seen.waived == FactUnknown
    or seen.standing == StandingUnknown) implies recheckStep(rejection, seen) != ConfirmRejection
pure def lawAReopenedPullIsNeverConfirmed(rejection: Rejection, seen: RecheckFacts): bool =
  seen.open implies recheckStep(rejection, seen) != ConfirmRejection
```

### Waive and trust work only for someone with write access

`/slopbot waive`, in a comment or in the text of a submitted review, ends a
pull request's charge for good, whether it is still open, in its notice or
already charged, and takes back an ask that stands. The card service refunds a
waived charge, so a waive needs only write access: it still works after the
gate was turned off, the repository went private or it registered a Slop
project, wherever the gate was ever on. `/slopbot trust @login` adds that
account, by permanent ID, to this repository's trusted list and takes back its
standing asks here, only while the gate runs. A reopen, a trust and turning the
gate off each end a rejection until its charge is decided. If Stripe already
took the money, it goes back. The sender is the signed
webhook's sender, checked against GitHub's own answer about their permission.
Anyone else's command does nothing, and an unanswered permission read is tried
again.

```quint
type CommandStep = RunCommand | IgnoreCommand | RetryCommand
type RejectionMark = Pending | Confirmed | Waived | Reopened | Landed | Unclear | Expired
type ChargeHeld = NotClaimed | BeingSent | Decided
pure def commandStep(waiving: bool, authorized: bool, access: Fact): CommandStep =
  if ((not(waiving) and not(authorized)) or access == FactNo) IgnoreCommand
  else if (access == FactUnknown) RetryCommand
  else RunCommand
pure def mayNotice(mark: RejectionMark): bool = mark == Pending or mark == Reopened or mark == Confirmed
pure def mayConfirm(mark: RejectionMark): bool = mark == Pending or mark == Confirmed
pure def personEnds(mark: RejectionMark, charge: ChargeHeld): bool = mayConfirm(mark) and charge != Decided
pure def lawAPersonStopsAChargeNotYetMade(mark: RejectionMark): bool = mayConfirm(mark) implies personEnds(mark, BeingSent)
pure def lawOnlyAMaintainerCommands(waiving: bool, authorized: bool, access: Fact): bool =
  commandStep(waiving, authorized, access) == RunCommand implies ((waiving or authorized) and access == FactYes)
pure def lawAMaintainerCanAlwaysWaive(authorized: bool): bool = commandStep(true, authorized, FactYes) == RunCommand
pure def lawAWaivedRejectionStays(mark: RejectionMark): bool =
  mark == Waived implies (not(mayNotice(mark)) and not(mayConfirm(mark)))
```

### A charged rejection is read for a lost waive once a day for a week

The delivery of a `/slopbot waive` comment can be lost after the card service
recorded its charge. For seven days after the charge row was made, Slopbot
reads the pull request's comments and reviews again: at the rejection's next
look, within a day of the charge, then daily, and a last time when the seven
days end. A waive from an account with write access marks the rejection
waived, and the card service refunds what was paid. A pull request, comments
or a permission that cannot be read is tried again an hour later. The gate
being off, or the repository private, does not stop these reads. In the off
and record modes there are none.

```quint
pure val waiveLookSeconds = 604800
pure def lastWaiveLook(chargedAt: int): int = chargedAt + waiveLookSeconds
pure def waiveLookDue(chargedAt: int, dueAt: int, now: int): bool = dueAt <= now and dueAt <= lastWaiveLook(chargedAt)
pure def nextWaiveLook(chargedAt: int, now: int, found: Fact): int =
  val later = now + (if (found == FactUnknown) recheckSeconds else daySeconds)
  if (now < lastWaiveLook(chargedAt) and later > lastWaiveLook(chargedAt)) lastWaiveLook(chargedAt) else later
pure def lawTheWeekEndsWithALook(chargedAt: int, now: int, found: Fact): bool =
  now < lastWaiveLook(chargedAt) implies
    (nextWaiveLook(chargedAt, now, found) > now and waiveLookDue(chargedAt, nextWaiveLook(chargedAt, now, found), lastWaiveLook(chargedAt)))
pure def lawNoLookAfterTheWeek(chargedAt: int, now: int, found: Fact): bool =
  now >= lastWaiveLook(chargedAt) implies not(waiveLookDue(chargedAt, nextWaiveLook(chargedAt, now, found), now + waiveLookSeconds))
```

### Samples cover each mode, ask and answer

```quint
pure val viewBase: ReviewFacts = { mode: CardLive, authorized: true, holder: true, sameAuthor: true, open: true, draft: false }
pure val viewValues = Set(viewBase, { ...viewBase, mode: CardOff }, { ...viewBase, mode: CardRecord }, { ...viewBase, mode: CardTest }, { ...viewBase, mode: CardPaused },
  { ...viewBase, authorized: false }, { ...viewBase, holder: false }, { ...viewBase, sameAuthor: false }, { ...viewBase, open: false },
  { ...viewBase, draft: true })
pure val askCentsValues = Set(0, 200, 500)
pure val termsCentsValues = Set(0, 200, 500)
pure val acceptedCentsValues = Set(0, 200, 500)
pure val chargedAtValues = Set(1000000)
pure val nowValues = Set(1000000, 1003600, 1086400, 1459200, 1600000, 1604799, 1604800, 1700000, 1804800)
pure val foundValues = Set(FactYes, FactNo, FactUnknown)
pure val repoBase: CardRepository = { registered: false, flatFee: false, depositGate: false, installed: true, publicRepo: true,
  ownerRestricted: false }
pure val repoValues = Set(repoBase, { ...repoBase, registered: true }, { ...repoBase, registered: true, flatFee: true }, { ...repoBase, depositGate: true },
  { ...repoBase, installed: false }, { ...repoBase, publicRepo: false }, { ...repoBase, ownerRestricted: true })
pure val authorBase: AuthorFacts = { bot: false, trusted: false, insider: FactNo, mergedBefore: FactNo }
pure val authorValues = Set(authorBase, { ...authorBase, bot: true }, { ...authorBase, trusted: true },
  { ...authorBase, insider: FactYes }, { ...authorBase, insider: FactUnknown }, { ...authorBase, mergedBefore: FactYes },
  { ...authorBase, mergedBefore: FactUnknown })
pure val askBase: AskView = { state: Asked, mode: CardLive, askedAt: 1000000, closeAt: 1086400 }
pure val askValues = Set(askBase, { ...askBase, state: NoAsk, mode: CardOff, askedAt: 0, closeAt: 0 }, { ...askBase, state: Carded },
  { ...askBase, state: ClosedForCard }, { ...askBase, state: Settled },
  { ...askBase, state: Carded, mode: CardTest },
  { ...askBase, state: Carded, mode: CardRecord, closeAt: 0 }, { ...askBase, state: Settled, mode: CardRecord, closeAt: 0 })
pure val askFactsBase: AskFacts = { mode: CardLive, authorized: true, enabledSince: 1000, openedAt: 999000, draft: false,
  standing: Newcomer, holder: false, undecided: 0, waived: false, reopenedByAuthor: false, invited: false, now: 1000600 }
pure val factsValues = Set(askFactsBase, { ...askFactsBase, mode: CardOff }, { ...askFactsBase, mode: CardPaused }, { ...askFactsBase, mode: CardRecord },
  { ...askFactsBase, mode: CardTest, holder: true }, { ...askFactsBase, authorized: false }, { ...askFactsBase, draft: true },
  { ...askFactsBase, standing: Excused }, { ...askFactsBase, standing: StandingUnknown }, { ...askFactsBase, holder: true },
  { ...askFactsBase, holder: true, undecided: 4 }, { ...askFactsBase, holder: true, undecided: 5 }, { ...askFactsBase, undecided: 5 },
  { ...askFactsBase, waived: true }, { ...askFactsBase, now: 1086400 }, { ...askFactsBase, reopenedByAuthor: true },
  { ...askFactsBase, invited: true, now: 1086400 }, { ...askFactsBase, invited: true, undecided: 5 }, { ...askFactsBase, openedAt: 1000 }, { ...askFactsBase, openedAt: 1000, now: 1086400 }, { ...askFactsBase, holder: true, now: 3592000 })
pure val closerFactsBase: CloserFacts = { id: 7, appId: 1, authorId: 2, bot: false, viaApp: false, baseDeleted: false, access: FactYes }
pure val closeBase: CloseFacts = { merged: false, closer: CloserMaintainer, landed: FactNo, tooLong: false, closedAt: 1200000, wanted: WantedNone }
pure val whoValues = Set(closerFactsBase, { ...closerFactsBase, id: 0 }, { ...closerFactsBase, id: 1 }, { ...closerFactsBase, id: 2 },
  { ...closerFactsBase, bot: true }, { ...closerFactsBase, viaApp: true }, { ...closerFactsBase, baseDeleted: true }, { ...closerFactsBase, access: FactNo }, { ...closerFactsBase, access: FactUnknown })
pure val closedValues = Set(closeBase, { ...closeBase, merged: true }, { ...closeBase, closer: CloserUnknown },
  { ...closeBase, closer: CloserSlopbot }, { ...closeBase, closer: CloserBot }, { ...closeBase, closer: CloserAuthor },
  { ...closeBase, closer: CloserOther }, { ...closeBase, landed: FactYes }, { ...closeBase, landed: FactUnknown },
  { ...closeBase, landed: FactUnknown, tooLong: true }, { ...closeBase, closer: CloserUnknown, landed: FactUnknown, tooLong: true },
  { ...closeBase, closedAt: 3592000 }, { ...closeBase, wanted: WantedKept }, { ...closeBase, wanted: WantedWaiting }, { ...closeBase, wanted: WantedReturns })
pure val recheckBase: RecheckFacts = { readable: true, authorized: true, sameAuthor: true, standing: Newcomer,
  waived: FactNo, open: false, merged: false,
  closer: CloserMaintainer, landed: FactNo, tooLong: false, closedAt: 1200000, holder: true, wanted: WantedNone, now: 1459200 }
pure val seenValues = Set(recheckBase, { ...recheckBase, readable: false }, { ...recheckBase, authorized: false },
  { ...recheckBase, holder: false }, { ...recheckBase, holder: false, readable: false }, { ...recheckBase, holder: false, now: 1459199 },
  { ...recheckBase, sameAuthor: false }, { ...recheckBase, standing: Excused }, { ...recheckBase, standing: StandingUnknown },
  { ...recheckBase, waived: FactYes }, { ...recheckBase, waived: FactUnknown }, { ...recheckBase, open: true }, { ...recheckBase, merged: true },
  { ...recheckBase, closer: CloserUnknown }, { ...recheckBase, closer: CloserBot }, { ...recheckBase, landed: FactYes },
  { ...recheckBase, landed: FactUnknown }, { ...recheckBase, waived: FactUnknown, tooLong: true }, { ...recheckBase, closedAt: 1300000 }, { ...recheckBase, closedAt: 3592000, now: 3600000 }, { ...recheckBase, now: 1459199 },
  { ...recheckBase, wanted: WantedKept }, { ...recheckBase, wanted: WantedWaiting }, { ...recheckBase, wanted: WantedReturns },
  { ...recheckBase, now: 3792000 }, { ...recheckBase, readable: false, now: 3792000 })
pure val rejectionValues = Set({ askedAt: 1000000, noticed: true, closedAt: 1200000, noticeEnds: 1459200, confirmed: false },
  { askedAt: 1000000, noticed: false, closedAt: 1200000, noticeEnds: 1203600, confirmed: false },
  { askedAt: 1000000, noticed: true, closedAt: 1200000, noticeEnds: 1459200, confirmed: true })
pure val everyoneValues = Set(true, false)
pure val mergedBeforeValues = Set(FactYes, FactNo, FactUnknown)
pure val invitationValues = Set(NoInvitation, WasInvited, InvitationUnread)
pure val keptAtValues = Set(0, 1200001, 1804799, 1804800)
pure val closedAtValues = Set(1200000)
```
