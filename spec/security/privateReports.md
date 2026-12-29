# Private reports for a repository that is not listed

Operator decision, 28 December 2026: a public repository that uses Slopbot may
take private vulnerability reports without being listed on Slop Cash. The
report, its [screening](./screening.md), its [case](./cases.md), its appeals
and the owner's Inbox are the ones a listed project has. What is different is
kept here: who may turn it on, when a new report is accepted, and how much
work it may ask for.

It is a public repository's own switch. It offers no reward, asks the reporter
for no [deposit](./reportDeposit.md), and promises nothing about payment. It
is no listing: the repository's record is
[never listed](../backend/projects.md), so no public list, feed, pool, vault,
Points total, prize, paid program, monthly close or admission scan reads it,
and the [card gate](../slopbot/cardGate.md) still sees a repository with no
Slop project. Turning it on does not count as adding Slopbot for a referral.

## Story: Take private reports for a repository without listing it

> As a maintainer of a public repository, I want a private place where
> strangers can report a vulnerability and where junk is screened out first,
> without listing my project or offering money.

### Only a current administrator turns it on, on a public repository that has Slopbot

The switch reads GitHub live, by the repository's permanent ID, each time it is
used (`readAccess` in `apps/backend/src/authority/live.vibe`). Turning it on
needs an administrator of the repository, Slopbot installed on it, a public
repository, and no listed project. Turning it off needs an administrator only.
Slopbot's installation is how GitHub answers who administers a repository, so
while Slopbot is gone nobody can be confirmed: no new report is accepted
anyway, and the switch and the earlier reports open again once it is back.
An answer GitHub does not give refuses the change and asks the person to try
again; it is never read as a no. Turning it on the first time records the
repository's unlisted record and the switch in one write. Turning it on again
changes the switch alone, so its earlier reports are still there. Every change
is kept with the account that made it, and an administrator may turn on what is
already on, which only adds their name.

```quint
type Read = ReadYes | ReadNo | ReadUnavailable
type RepositoryRecord = NoRecord | UnlistedRecord | ListedProject
type RepositoryRead = { sameRepository: Read, publicRepository: Read, installed: Read }
type SwitchOutcome = Switched | NotAdministrator | GithubUnavailable | SlopbotMissing | RepositoryPrivate | AlreadyListed
type PrivateReports = { record: RepositoryRecord, on: bool, day: int, today: int, received: int }
pure val initial: PrivateReports = { record: NoRecord, on: false, day: 1, today: 0, received: 0 }
pure val readable: RepositoryRead = { sameRepository: ReadYes, publicRepository: ReadYes, installed: ReadYes }
pure def onOutcome(r: PrivateReports, administrator: Read, repository: RepositoryRead): SwitchOutcome =
  if (administrator == ReadUnavailable or repository.sameRepository == ReadUnavailable or repository.publicRepository == ReadUnavailable or
    repository.installed == ReadUnavailable) GithubUnavailable
  else if (repository.installed == ReadNo) SlopbotMissing
  else if (administrator == ReadNo or repository.sameRepository == ReadNo) NotAdministrator
  else if (repository.publicRepository == ReadNo) RepositoryPrivate
  else if (r.record == ListedProject) AlreadyListed
  else Switched
pure def canTurnOn(r: PrivateReports, by: int, administrator: Read, repository: RepositoryRead): bool =
  by > 0 and onOutcome(r, administrator, repository) == Switched
pure def turnOn(r: PrivateReports, by: int, administrator: Read, repository: RepositoryRead): PrivateReports = { ...r, record: UnlistedRecord, on: true }
pure def canTurnOff(r: PrivateReports, by: int, administrator: Read): bool = by > 0 and r.on and administrator == ReadYes
pure def turnOff(r: PrivateReports, by: int, administrator: Read): PrivateReports = { ...r, on: false }
pure def lawUnreadIsNeverANo(r: PrivateReports, administrator: Read, repository: RepositoryRead): bool =
  (administrator == ReadUnavailable or repository.installed == ReadUnavailable) implies onOutcome(r, administrator, repository) == GithubUnavailable
pure def lawOnlyAnAdministratorSwitches(r: PrivateReports, by: int, administrator: Read, repository: RepositoryRead): bool =
  administrator != ReadYes implies not(canTurnOn(r, by, administrator, repository)) and not(canTurnOff(r, by, administrator))
pure def stepRecordIsKept(before: PrivateReports, after: PrivateReports): bool =
  (before.record == UnlistedRecord implies after.record != NoRecord) and (before.record == ListedProject implies after.record == ListedProject)
pure def alwaysOnHasAnUnlistedRecord(r: PrivateReports): bool = r.on implies r.record == UnlistedRecord
pure def sometimesTakingReports(r: PrivateReports): bool = r.on
```

### A new report needs the switch on and the same public repository with Slopbot on it now

The report page and the report itself read the repository again, by its
permanent ID. A renamed or transferred repository is the same repository, and
its page follows its new name. A repository that went private, was deleted, or
no longer has Slopbot takes no new report, and one whose name now belongs to
another repository is not found. When GitHub cannot say, the page asks the
reporter to try again and nothing is created. A repository takes at most five
new reports a UTC day, counted in the write that stores the report, beside the
ten an hour each account may [begin](./intake.md); a sixth is told to come
back the next day. A report sent
to a repository that is closed for any of these reasons is answered as a
project that does not exist. Turning the switch off, or listing the project, stops new
reports here and touches none already received: they stay readable, decidable
and open to appeal. A listed project takes reports on its own page, with the
history it had.

A report here is never copied to GitHub's private advisories from Slop,
because an unlisted repository's advisory setting is not observed
([readiness](./reportingReadiness.md)).

```quint
pure val dailyReports = 5
type ReportOutcome = Accepts | Closed | TryLater | TryTomorrow
pure def reportOutcome(r: PrivateReports, repository: RepositoryRead): ReportOutcome =
  if (not(r.on) or r.record != UnlistedRecord) Closed
  else if (repository.sameRepository == ReadNo or repository.publicRepository == ReadNo or repository.installed == ReadNo) Closed
  else if (repository != readable) TryLater
  else if (r.today >= dailyReports) TryTomorrow
  else Accepts
pure def canReceive(r: PrivateReports, repository: RepositoryRead): bool = reportOutcome(r, repository) == Accepts
pure def receive(r: PrivateReports, repository: RepositoryRead): PrivateReports = { ...r, today: r.today + 1, received: r.received + 1 }
pure def canNextDay(r: PrivateReports): bool = r.day < 3
pure def nextDay(r: PrivateReports): PrivateReports = { ...r, day: r.day + 1, today: 0 }
pure def canListProject(r: PrivateReports): bool = r.record != ListedProject
pure def listProject(r: PrivateReports): PrivateReports = { ...r, record: ListedProject, on: false }
pure def alwaysDailyLimit(r: PrivateReports): bool = r.today >= 0 and r.today <= dailyReports and r.received >= r.today
pure def stepReportsAreKept(before: PrivateReports, after: PrivateReports): bool = after.received >= before.received
pure def stepNewReportNeedsTheSwitch(before: PrivateReports, after: PrivateReports): bool =
  after.received > before.received implies before.on and before.record == UnlistedRecord
pure def lawGoneOrPrivateRepositoryIsClosed(r: PrivateReports, repository: RepositoryRead): bool =
  (repository.publicRepository == ReadNo or repository.installed == ReadNo or repository.sameRepository == ReadNo) implies not(canReceive(r, repository))
pure def lawUnreadRepositoryCreatesNothing(r: PrivateReports, repository: RepositoryRead): bool =
  (repository.publicRepository == ReadUnavailable or repository.installed == ReadUnavailable or repository.sameRepository == ReadUnavailable) implies
    not(canReceive(r, repository))
pure def sometimesDailyLimitReached(r: PrivateReports): bool = r.today == dailyReports
pure def sometimesOffWithReports(r: PrivateReports): bool = r.record == UnlistedRecord and not(r.on) and r.received > 0
pure def sometimesListedWithReports(r: PrivateReports): bool = r.record == ListedProject and r.received > 0
```

### Only a live repository permission opens a report, never a recorded owner

The people who read and decide these reports are the accounts that turned the
switch on or off, and each is checked against GitHub when it asks: it must
administer the repository then. Write access is not enough, though it is for a
[listed project](./continuity.md). The owner the record names is not
enough by itself, because the repository may have been transferred since and
no owner revision follows it. So a former owner loses the reports with the
repository, one who only writes to it now loses them too, and a new administrator who turns the switch on, or saves it
again, gets them.

```quint
type RecordRole = RecordOwner | RecordEditor | Stranger
pure def readsReports(record: RepositoryRecord, role: RecordRole, permission: Read): bool =
  match record {
    | UnlistedRecord => role != Stranger and permission == ReadYes
    | ListedProject => role != Stranger and (role == RecordOwner or permission == ReadYes)
    | NoRecord => false
  }
pure def lawFormerOwnerOfAnUnlistedRepositoryReadsNothing(role: RecordRole, permission: Read): bool =
  permission != ReadYes implies not(readsReports(UnlistedRecord, role, permission))
```

### Unlisted reports get their own daily share and never go before a listed project's

[Screening](./screening.md) retries, [assessment](./assessment.md) retries and
[routine decisions](./routineDecisions.md) each have a daily limit. Reports to
unlisted repositories spend a separate, smaller limit, and one is taken only
when no listed project's report can be. A routine pass looks at up to five of
them after the listed ones. So any number of unlisted repositories
leaves a listed project's day unchanged. A first screening beyond the share waits,
still queued, for the next UTC day. A reminder about a report left waiting goes
only to accounts the record names whose permission GitHub confirms now.

```quint
type Lane = ListedLane | UnlistedLane | NoLane
type Workload = { listedWaiting: bool, unlistedWaiting: bool, listedUsed: int, unlistedUsed: int }
pure val unlistedDailyShare = 20
pure def laneOf(work: Workload, listedLimit: int): Lane =
  if (work.listedWaiting and work.listedUsed < listedLimit) ListedLane
  else if (work.unlistedWaiting and work.unlistedUsed < unlistedDailyShare) UnlistedLane
  else NoLane
pure def lawListedProjectsAreNeverSlowed(work: Workload, listedLimit: int): bool =
  (work.listedWaiting and work.listedUsed < listedLimit) implies laneOf(work, listedLimit) == ListedLane
pure def lawUnlistedShareIsBounded(work: Workload, listedLimit: int): bool =
  work.unlistedUsed >= unlistedDailyShare implies laneOf(work, listedLimit) != UnlistedLane
```

### Counts for the operator name no repository

The keyed operator read `GET /api/v1/operator/private-reports` answers two
counts: repositories with the switch on, and reports received by unlisted
records. It names no repository, person or report, and answers 404 without its
key.

```quint
pure val byValues = Set(0, 1)
pure val administratorValues = Set(ReadYes, ReadNo, ReadUnavailable)
pure val repositoryValues = tuples(administratorValues, administratorValues, administratorValues).map(x =>
  { sameRepository: x._1, publicRepository: x._2, installed: x._3 })
pure val roleValues = Set(RecordOwner, RecordEditor, Stranger)
pure val permissionValues = administratorValues
pure val listedLimitValues = Set(0, 120, 150)
pure val workValues = tuples(Set(true, false), Set(true, false), Set(0, 119, 120, 150), Set(0, 19, 20)).map(x =>
  { listedWaiting: x._1, unlistedWaiting: x._2, listedUsed: x._3, unlistedUsed: x._4 })
pure val weight_receive = 6
pure val eval_witness_sometimesDailyLimitReached = (("turnOn", 1, ReadYes, readable), ("receive", readable, 1), ("receive", readable, 1),
  ("receive", readable, 1), ("receive", readable, 1), ("receive", readable, 1))
```
