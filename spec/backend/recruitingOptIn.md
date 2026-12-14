# Recruiting opt-in and Inbox introductions

Issue #4060: a contributor may opt in on their account settings to appear in a
public recruiting directory filterable by language and project and to receive
employer introduction requests strictly through Slop Inbox. The setting starts
off by default, states what it shares in plain words, sends zero emails, and
never exposes a member's email address or contact details.

## Story: Manage recruiting opt-in on account settings

> As a contributor, I want my recruiting opt-in to start off by default with a
> plain-words disclosure of what is shared, and I want to turn it on or off at
> any time.

### Recruiting opt-in starts off by default and never exposes a member's email

A member's email address is typed as `SecretEmail` with no declassification
path: nothing in the recruiting directory, profile status, or introduction flow
may ever read, derive from, or return it. Opt-in starts `false`. Only the
member with an open, public account may turn opt-in on (with bounded languages
and projects) or off. Closing the account turns opt-in off and removes the
member from the directory. Every change records an append-only audit entry.

```quint
type SecretEmail = str
type RecruitingActor = Member | Employer | System
type RecruitingProfile = {
  memberId: str,
  accountOpen: bool,
  accountPublic: bool,
  optedIn: bool,
  email: SecretEmail,
  languages: Set[str],
  projects: Set[str],
  inboxIntros: int,
  emailsSent: int,
  recentRequesters: Set[str],
  auditCount: int
}
pure val recruitingDisclosure = "Turning this on lists your public GitHub login, languages, and projects in the recruiting directory and lets signed-in employers send introduction requests to your Slop Inbox. Slop never shares your email address and sends no recruiting emails."
pure val maxLanguages = 10
pure val maxProjects = 20
pure val minMessageLength = 10
pure val maxMessageLength = 1000
pure val initial: RecruitingProfile = {
  memberId: "101",
  accountOpen: true,
  accountPublic: true,
  optedIn: false,
  email: "",
  languages: Set(),
  projects: Set(),
  inboxIntros: 0,
  emailsSent: 0,
  recentRequesters: Set(),
  auditCount: 0
}
pure def listedInDirectory(r: RecruitingProfile): bool =
  r.optedIn and r.accountOpen and r.accountPublic
pure def matchesDirectoryFilter(r: RecruitingProfile, language: str, project: str): bool =
  listedInDirectory(r)
    and (language == "" or r.languages.contains(language))
    and (project == "" or r.projects.contains(project))
pure def canEnableOptIn(r: RecruitingProfile, languages: Set[str], projects: Set[str], by: RecruitingActor): bool =
  by == Member and r.accountOpen and r.accountPublic
    and languages.size() <= maxLanguages and projects.size() <= maxProjects
pure def enableOptIn(r: RecruitingProfile, languages: Set[str], projects: Set[str], by: RecruitingActor): RecruitingProfile =
  { ...r, optedIn: true, languages: languages, projects: projects, auditCount: r.auditCount + 1 }
pure def canDisableOptIn(r: RecruitingProfile, by: RecruitingActor): bool =
  by == Member and r.optedIn
pure def disableOptIn(r: RecruitingProfile, by: RecruitingActor): RecruitingProfile =
  { ...r, optedIn: false, auditCount: r.auditCount + 1 }
pure def canCloseAccount(r: RecruitingProfile, by: RecruitingActor): bool =
  by == System and r.accountOpen
pure def closeAccount(r: RecruitingProfile, by: RecruitingActor): RecruitingProfile =
  { ...r, accountOpen: false, optedIn: false, auditCount: r.auditCount + 1 }
pure def canRecordMemberEmail(r: RecruitingProfile, email: SecretEmail, by: RecruitingActor): bool =
  by == System
pure def recordMemberEmail(r: RecruitingProfile, email: SecretEmail, by: RecruitingActor): RecruitingProfile =
  { ...r, email: email }
pure def alwaysZeroEmailsAndBoundedMetadata(r: RecruitingProfile): bool =
  r.emailsSent == 0 and r.inboxIntros >= 0 and r.auditCount >= 0
    and r.languages.size() <= maxLanguages and r.projects.size() <= maxProjects
pure def alwaysClosedNeverOptedInOrListed(r: RecruitingProfile): bool =
  not(r.accountOpen) implies (not(r.optedIn) and not(listedInDirectory(r)))
pure def alwaysOptedOutNeverListed(r: RecruitingProfile): bool =
  not(r.optedIn) implies not(listedInDirectory(r))
pure def stepAuditMonotonic(before: RecruitingProfile, after: RecruitingProfile): bool =
  after.auditCount >= before.auditCount
pure def lawInitialIsOff(flag: bool): bool =
  not(initial.optedIn) and not(listedInDirectory(initial)) and initial.emailsSent == 0
pure def lawFilterRequiresListed(r: RecruitingProfile, language: str, project: str): bool =
  matchesDirectoryFilter(r, language, project) implies listedInDirectory(r)
pure def lawEmployerCannotToggleOptIn(r: RecruitingProfile, languages: Set[str], projects: Set[str]): bool =
  not(canEnableOptIn(r, languages, projects, Employer)) and not(canDisableOptIn(r, Employer))
pure def sometimesOptedInAndListed(r: RecruitingProfile): bool =
  listedInDirectory(r) and r.languages.size() > 0 and r.projects.size() > 0
pure def sometimesTurnedOffAfterOptIn(r: RecruitingProfile): bool =
  not(r.optedIn) and r.auditCount >= 2
```

## Story: Request an employer introduction strictly via Slop Inbox

> As an employer, I want to request an introduction to an opted-in contributor
> through Slop Inbox without learning their email address, and browse opted-in
> contributors filtered by language and project.

### Introductions reach only opted-in open contributors through Slop Inbox with zero emails

Only an authenticated employer distinct from the contributor may request an
introduction, and only while the contributor is opted in with an open public
account and has not already received a recent request from the same requester.
The company and role minima (2) and the message minimum count visible
characters — combining marks, format/control/private-use characters,
noncharacters, specials and blank fillers show nothing and do not count —
while the maxima bound the raw length.
Delivery writes strictly to Slop Inbox (`inboxIntros` increments by one) and
never enqueues or sends any email (`emailsSent` remains zero). The Inbox
notification subject always starts with the verified `@requesterLogin`
followed by the self-declared company, so the recipient always sees the
verified sender even when the message is at the 1,000-character maximum and
the detail prefix is shortened at a field boundary ending in `…: `, or
dropped whole, to keep the detail within its bound.

```quint
pure def mayReceiveIntro(r: RecruitingProfile, requesterId: str): bool =
  listedInDirectory(r) and requesterId != "" and requesterId != r.memberId
    and not(r.recentRequesters.contains(requesterId))
pure def canRequestIntroduction(r: RecruitingProfile, requesterId: str, by: RecruitingActor): bool =
  by == Employer and mayReceiveIntro(r, requesterId)
pure def requestIntroduction(r: RecruitingProfile, requesterId: str, by: RecruitingActor): RecruitingProfile =
  {
    ...r,
    inboxIntros: r.inboxIntros + 1,
    recentRequesters: r.recentRequesters.union(Set(requesterId))
  }
pure def stepIntroOnlyWhenOptedIn(before: RecruitingProfile, via: str, after: RecruitingProfile): bool =
  (via == "requestIntroduction") implies (
    listedInDirectory(before)
      and after.inboxIntros == before.inboxIntros + 1
      and after.emailsSent == 0
  )
pure def lawSelfIntroRefused(r: RecruitingProfile): bool =
  not(mayReceiveIntro(r, r.memberId))
pure def lawOptedOutRefusesIntro(r: RecruitingProfile, requesterId: str): bool =
  not(r.optedIn) implies not(mayReceiveIntro(r, requesterId))
pure def sometimesIntroDeliveredViaInbox(r: RecruitingProfile): bool =
  r.inboxIntros > 0 and r.emailsSent == 0
pure val languagesValues = Set(Set(), Set("TypeScript"), Set("Rust", "TypeScript"))
pure val projectsValues = Set(Set(), Set("slop"), Set("slop", "vibestack"))
pure val languageValues = Set("", "TypeScript", "Rust", "Go")
pure val projectValues = Set("", "slop", "vibestack", "other")
pure val requesterIdValues = Set("", "101", "202", "303")
pure val emailValues = Set("", "alice@example.com")
pure val byValues = Set(Member, Employer, System)
pure val eval_witness_sometimesOptedInAndListed = (
  ("enableOptIn", Set("TypeScript"), Set("slop"), Member)
)
pure val eval_witness_sometimesIntroDeliveredViaInbox = (
  ("recordMemberEmail", "alice@example.com", System),
  ("enableOptIn", Set("TypeScript"), Set("slop"), Member),
  ("requestIntroduction", "202", Employer)
)
pure val eval_witness_sometimesTurnedOffAfterOptIn = (
  ("enableOptIn", Set("TypeScript"), Set("slop"), Member),
  ("disableOptIn", Member)
)
```
