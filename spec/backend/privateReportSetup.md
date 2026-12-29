# Private report setup

`GET` and `POST /api/v1/private-reports` are the switch behind [private
reports](../security/privateReports.md) on `/slopbot/setup`, and `GET
/api/v1/private-reports/page` is what a repository's report page
(`/report/<owner>/<repo>`) reads. The routes live in
`apps/backend/src/privateReports/`, because turning the switch on for the first
time writes a [project record](./projects.md) (operator decision,
28 December 2026).

## Story: Switch private reports from Slopbot's setup

> As a repository administrator, I want one switch beside my Slopbot settings
> that opens or closes private reports, and a page I can link to, without
> writing a project first.

### The first switch opens one record, and every later one only adds a line

The outcome of turning on is [the live read's](../security/privateReports.md).
A switch that passes opens the unlisted record when the repository has none,
and otherwise adds a line naming who turned it on. The record is found by the
repository's permanent ID, so a rename finds the same one. Turning off adds a
line only when it was on. A repository that has a listed project, open or
retired, is refused and told that its reports are set there. A repository
GitHub no longer shows to the public is found by the name its record holds, so
its administrator can still turn it off; anyone else is told that no public
repository has that name. Reading the setting answers a person who is not an
administrator, or a repository without Slopbot, with that reason and never with
whether reports are on. A different project that asks for the ID a record holds
is told that the ID is taken, as for any other project. The record takes the project ID `owner-repository`,
with the repository's permanent ID added when that is taken.

For now, listing a repository that has such a record is refused once the
caller's access to it is confirmed, and the setup page says so before the switch
is pressed (operator decision, 29 December 2026). It opens once every data
server runs code that accepts a project history starting at revision 2.

```quint
import privateReports as R from "../security/privateReports"
type SwitchStep = OpenRecord | AddLine | NoChange | RefuseSwitch
pure def onStep(record: R::RepositoryRecord, switching: R::SwitchOutcome): SwitchStep =
  if (switching != R::Switched) RefuseSwitch
  else match record {
    | NoRecord => OpenRecord
    | UnlistedRecord => AddLine
    | ListedProject => RefuseSwitch
  }
pure def offStep(administrator: R::Read, on: bool): SwitchStep =
  if (administrator != R::ReadYes) RefuseSwitch
  else if (on) AddLine
  else NoChange
pure def lawAListedProjectIsNeverSwitchedHere(switching: R::SwitchOutcome): bool = onStep(R::ListedProject, switching) == RefuseSwitch
pure def lawOnlyAnAdministratorTurnsOff(administrator: R::Read, on: bool): bool =
  offStep(administrator, on) != RefuseSwitch implies administrator == R::ReadYes
pure def lawOneRecordPerRepository(switching: R::SwitchOutcome): bool = onStep(R::UnlistedRecord, switching) != OpenRecord
```

### The report page opens only while a report could be sent

The page is public. It is open while the switch is on, the repository is
public, it is still the repository the record names, and Slopbot is installed
on it. An answer GitHub does not give is shown as "try again", never as
closed, and a closed page says the same thing whether the repository never
turned reports on, turned them off, or does not exist. The page says that
there is no reward and names no number of reports.

```quint
type PageState = PageOpen | PageClosed | PageUnread
pure def pageState(record: R::RepositoryRecord, on: bool, repository: R::RepositoryRead): PageState =
  if (record != R::UnlistedRecord or not(on)) PageClosed
  else if (repository.sameRepository == R::ReadNo or repository.publicRepository == R::ReadNo or repository.installed == R::ReadNo) PageClosed
  else if (repository.sameRepository == R::ReadYes and repository.publicRepository == R::ReadYes and repository.installed == R::ReadYes) PageOpen
  else PageUnread
pure def lawAnOpenPageIsAPublicRepository(record: R::RepositoryRecord, on: bool, repository: R::RepositoryRead): bool =
  pageState(record, on, repository) == PageOpen implies (on and repository.publicRepository == R::ReadYes)
pure val administratorValues = Set(R::ReadYes, R::ReadNo, R::ReadUnavailable)
pure val onValues = Set(true, false)
pure val recordValues = Set(R::NoRecord, R::UnlistedRecord, R::ListedProject)
pure val switchingValues = Set(R::Switched, R::NotAdministrator, R::GithubUnavailable, R::SlopbotMissing, R::RepositoryPrivate, R::AlreadyListed)
pure val repositoryValues = R::repositoryValues
```
