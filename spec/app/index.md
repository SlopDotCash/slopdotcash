# App

The Slop application in `apps/app`: the route shell every page of the product
renders in. It reads the address the browser opened and names the one page it
shows, with the project, cycle or contributor the address carries. The pages
themselves and the machines they drive are the [frontend](../frontend/) specs.
Which route an address opens is decided here, and nowhere else. The few
addresses whose pages have no route kind are named here too, as unknown to
the shell; the frontend opens their pages in place of the not-found page.

## Story: Open a page by its address

> As a visitor, I want every Slop address, including an old one, to open the
> page it names, and an address that names nothing to say so, so that a link
> never strands me.

### The shell shows one route, opened from the address

The shell starts on the home page. The browser hands it the path's segments,
already split at `/`, without empty ones, and percent-decoded, so a trailing
slash changes nothing; whether the query carries `x` (the X connection's
return to `/points`); and whether the hash is `#security-settings`. A path
that does not decode opens the unknown page.

```quint
type RouteKind = Home | HowItWorks | Sponsors | CycleArchive | Cycle | Points | Account | Login | Earnings | Inbox |
  Admin | NewProject | VettingEvidence | SecurityCases | Project | ManageProject | SecurityProgram | Profile |
  Fee | FeeReport | Requested | Prizes | Prize | PrizeNew | FundProject | Unknown
type Route = { kind: RouteKind, projectId: str, cycleId: str, login: str, owner: str, repo: str, number: str, caseId: str, prizeId: str }
type Shell = { route: Route, opened: int }

pure def page(kind: RouteKind): Route =
  { kind: kind, projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" }
pure val initial: Shell = { route: page(Home), opened: 0 }

pure def canOpen(s: Shell, segments: List[str]): bool = segments.every(segment => segment != "")
pure def open(s: Shell, segments: List[str], withX: bool, securitySettings: bool): Shell =
  { route: parse(segments, withX, securitySettings), opened: s.opened + 1 }
pure def openUndecodable(s: Shell): Shell = { route: page(Unknown), opened: s.opened + 1 }
```

### An old address opens the page that replaced it

`/wallet` is the account's wallets, `/verification` is How it works,
`/projects` is the home page, a project's `funding` and `awards` sections are
the project page itself, and a project's settings opened at
`#security-settings` are its security program. The other hashes development
adds or keeps on these redirects, such as the home page's `#projects`, only
scroll to a section of the page the route already names, so they are not part
of the route.

```quint
pure def canonical(segments: List[str], securitySettings: bool): List[str] =
  val third = segments.nthOr(2, "")
  if (segments == List("wallet")) List("account")
  else if (segments == List("verification")) List("how-it-works")
  else if (segments == List("projects")) List()
  else if (segments.length() == 3 and segments.nthOr(0, "") == "projects" and third == "manage" and securitySettings)
    List("projects", segments.nthOr(1, ""), "security")
  else if (segments.length() == 3 and segments.nthOr(0, "") == "projects" and (third == "funding" or third == "awards"))
    List("projects", segments.nthOr(1, ""))
  else segments
```

### Each address names exactly one route kind, and an address that names none is unknown

Each kind is a pattern of the canonical segments. No two patterns overlap,
and the parser returns the one that matches.

Slopbot's fee comment links a pull request's submission fee at
`/fee/<owner>/<repo>/<number>`, and the Inbox links a report's deposit at
`/fee/report/<case>`; neither page needs an account. The shell matches them
by shape alone, three segments `fee`, `report` and the case, or four
segments beginning `fee`, and hands the page its segments as they are:
whether they name a pull request (a GitHub login, a repository name of 1 to
100 letters, digits, `.`, `_` and `-` other than `.` and `..`, a number of 1
to 10 digits without a leading zero) or a case (`sc_` and 8 to 72 letters,
digits, `_` and `-`) is the page's to say, as "This address does not name a
pull request" or "This address does not name a report", not the unknown
page.

`/requested` opens the Requested repos page, whose `?flag=<owner>/<name>`
query is the page's to read, not the shell's.

`/prizes` explains prizes and lists the open ones, `/prizes/new` starts one and
`/prizes/<id>` opens one prize, carrying its record id as the page found it;
whether that id names a pot is the page's to say.

`/projects/<id>/fund` opens the page where a project's monthly pool is set up
and funded ([fund your pool](../frontend/fundPool.md)); it needs no account to
open.

```quint
pure def namedKind(segment: str): RouteKind =
  if (segment == "how-it-works") HowItWorks else if (segment == "sponsors") Sponsors
  else if (segment == "cycles") CycleArchive else if (segment == "account") Account else if (segment == "login") Login
  else if (segment == "earnings") Earnings else if (segment == "inbox") Inbox else if (segment == "admin") Admin
  else if (segment == "vetting-evidence") VettingEvidence else if (segment == "security") SecurityCases
  else if (segment == "requested") Requested else if (segment == "prizes") Prizes else Unknown
pure def namedPage(segment: str, kind: RouteKind): bool = kind != Unknown and namedKind(segment) == kind

pure def matchesKnown(kind: RouteKind, segments: List[str], withX: bool, securitySettings: bool): bool =
  val path = canonical(segments, securitySettings)
  val n = path.length()
  val first = path.nthOr(0, "")
  val second = path.nthOr(1, "")
  val third = path.nthOr(2, "")
  if (kind == Home) n == 0
  else if (kind == Points) n == 1 and first == "points" and not(withX)
  else if (kind == Account) n == 1 and (namedPage(first, Account) or (first == "points" and withX))
  else if (kind == Admin) (n == 1 and namedPage(first, Admin)) or (n == 3 and first == "admin" and second == "applications")
  else if (kind == NewProject) n == 2 and first == "projects" and second == "new"
  else if (kind == Project) n == 2 and first == "projects" and second != "new"
  else if (kind == ManageProject) n == 3 and first == "projects" and third == "manage"
  else if (kind == SecurityProgram) n == 3 and first == "projects" and third == "security"
  else if (kind == FundProject) n == 3 and first == "projects" and third == "fund"
  else if (kind == Profile) n == 2 and first == "contributors"
  else if (kind == Cycle) n == 3 and first == "cycles"
  else if (kind == FeeReport) n == 3 and first == "fee" and second == "report"
  else if (kind == Fee) n == 4 and first == "fee"
  else if (kind == PrizeNew) n == 2 and first == "prizes" and second == "new"
  else if (kind == Prize) n == 2 and first == "prizes" and second != "new"
  else if (kind == Unknown) false
  else n == 1 and namedPage(first, kind)

pure val knownKinds = List(Home, HowItWorks, Sponsors, CycleArchive, Cycle, Points, Account, Login, Earnings, Inbox, Admin,
  NewProject, VettingEvidence, SecurityCases, Project, ManageProject, SecurityProgram, Profile, Fee, FeeReport,
  Requested, Prizes, Prize, PrizeNew, FundProject)
pure def kindMatches(kind: RouteKind, segments: List[str], withX: bool, securitySettings: bool): bool =
  if (kind == Unknown) not(knownKinds.some(known => matchesKnown(known, segments, withX, securitySettings)))
  else matchesKnown(kind, segments, withX, securitySettings)

pure def parse(segments: List[str], withX: bool, securitySettings: bool): Route =
  val path = canonical(segments, securitySettings)
  val n = path.length()
  val first = path.nthOr(0, "")
  val second = path.nthOr(1, "")
  val third = path.nthOr(2, "")
  if (n == 0) page(Home)
  else if (n == 1 and first == "points") page(if (withX) Account else Points)
  else if (n == 1) page(namedKind(first))
  else if (n == 3 and first == "admin" and second == "applications") page(Admin)
  else if (n == 2 and first == "projects") (if (second == "new") page(NewProject) else { ...page(Project), projectId: second })
  else if (n == 3 and first == "projects" and third == "manage") { ...page(ManageProject), projectId: second }
  else if (n == 3 and first == "projects" and third == "security") { ...page(SecurityProgram), projectId: second }
  else if (n == 3 and first == "projects" and third == "fund") { ...page(FundProject), projectId: second }
  else if (n == 2 and first == "contributors") { ...page(Profile), login: second }
  else if (n == 2 and first == "prizes") (if (second == "new") page(PrizeNew) else { ...page(Prize), prizeId: second })
  else if (n == 3 and first == "cycles") { ...page(Cycle), projectId: second, cycleId: third }
  else if (n == 3 and first == "fee" and second == "report") { ...page(FeeReport), caseId: third }
  else if (n == 4 and first == "fee") { ...page(Fee), owner: second, repo: third, number: path.nthOr(3, "") }
  else page(Unknown)

pure def lawEachAddressNamesOneKind(kind: RouteKind, segments: List[str], withX: bool, securitySettings: bool): bool =
  (parse(segments, withX, securitySettings).kind == kind) iff kindMatches(kind, segments, withX, securitySettings)
```

### A route carries exactly the identifiers its page needs

A project page, its settings, its security program and its funding page carry
the project, a
cycle carries its project and its id, a profile carries the login, a
submission fee carries the owner, repository and number, a report's
deposit carries the case, and a prize pot carries its record id. No other
route carries any.

```quint
pure def needsProject(kind: RouteKind): bool = kind == Project or kind == ManageProject or kind == SecurityProgram or kind == Cycle or kind == FundProject
pure def alwaysRouteCarriesItsIdentifiers(s: Shell): bool =
  (s.route.projectId != "" iff needsProject(s.route.kind)) and (s.route.cycleId != "" iff s.route.kind == Cycle) and
  (s.route.login != "" iff s.route.kind == Profile) and (s.route.owner != "" iff s.route.kind == Fee) and
  (s.route.repo != "" iff s.route.kind == Fee) and (s.route.number != "" iff s.route.kind == Fee) and
  (s.route.caseId != "" iff s.route.kind == FeeReport) and (s.route.prizeId != "" iff s.route.kind == Prize)
```

### Every opening shows a page

The shell counts its openings, starting from none. Each opening, an address
that does not decode included, shows a page and adds one, so the count is
never negative.

```quint
pure def stepOpensOnePage(before: Shell, after: Shell): bool = after.opened == before.opened + 1
pure def alwaysOpenedIsNonnegative(s: Shell): bool = s.opened >= 0
```

### The record, receipts, earnings board, deposit, seasons, proving ground, sponsor programmes, recruiting and terms addresses are unknown to the shell

`/record`, `/receipts`, `/earnings-board`, `/deposit`, `/seasons`,
`/proving-ground`, `/sponsor-programmes` (and `/sponsor-programmes/<id>`),
`/recruiting`, the human checks page `/checks` and the terms pages `/referrals`,
`/buyback`, `/october-allocation`, `/sponsored-pools`, `/privacy`,
`/secure-your-repo` and `/learn`, the beginner's page (operator decision,
21 December 2026), and `/slopbot`, which offers Slopbot to maintainers (operator
decision, 22 December 2026), with its card terms at `/slopbot/terms`, its maintainer terms at
`/slopbot/maintainer-terms` and its deposit terms at `/slopbot/deposit-terms` (operator
decisions, 24 December 2026), its card pages
`/slopbot/card/<owner>/<repo>/<number>` and `/slopbot/setup` (operator decision,
23 December 2026) and its deposit page `/slopbot/deposit/<owner>/<repo>/<number>`
(operator decision, 24 December 2026), and `/report/<owner>/<repo>`, where a repository
that is not listed takes private security reports (operator decision, 28 December
2026), name no route kind. `/prize-pots`, the
old address of the prizes explainer, is a permanent redirect to `/prizes`
(operator decision, 8 December 2026), and `/sloperator`, the old address of
Sloperator's page, redirects permanently to `https://app.slop.cash/` (owner
decision, 11 December 2026). `/slop-tech` and `/vibestack` forward to
`https://slop.tech/` and `https://vibestack.fun/`, so a counted link can lead
from one Slop product to another (operator decision, 24 December 2026). The shell opens the unknown route for each, and
the frontend shows the page the address names instead of the not-found page.
Cloudflare counts every line of the redirect file from the first pattern on
towards a limit of 100 and ignores the lines past it, so the exact addresses
stand above every pattern, where they are not counted.

```quint
pure val frontendAddresses = Set("record", "receipts", "earnings-board", "deposit", "seasons", "proving-ground",
  "sponsor-programmes", "recruiting", "referrals", "buyback", "october-allocation",
  "sponsored-pools", "privacy", "secure-your-repo", "learn", "slopbot", "checks", "report")
pure def lawFrontendAddressesAreUnknownToTheShell(segment: str, withX: bool, securitySettings: bool): bool =
  frontendAddresses.contains(segment) implies parse(List(segment), withX, securitySettings).kind == Unknown
pure val segmentValues = frontendAddresses.union(Set("points", "account", "wallet", "verification", "projects"))
```

### A counted link forwards to its page and passes its source on

`/list/<owner>/<repo>` forwards to the new-project form with the repository as
`repo` and the source `list`, `/bet/<source>/<owner>/<repo>` forwards to the
same form with that repository and the named source, and `/go/<source>/<path>`
forwards to the named page with the source as `src`, so a project created from
the form is traced to the link that brought its maintainer (operator decision,
16 December 2026). The site's own code answers these links, because
Cloudflare's redirect file fills a placeholder only in a path, never in a query;
an address that is not one of these shapes falls through to that file.

```quint
type CountedLink =
  | ListLink({ owner: str, repo: str })
  | BetLink({ source: str, owner: str, repo: str })
  | GoLink({ source: str, path: str })
type Forward = { path: str, owner: str, repo: str, source: str }
pure def forward(link: CountedLink): Forward = match link {
  | ListLink(l) => { path: "projects/new", owner: l.owner, repo: l.repo, source: "list" }
  | BetLink(l) => { path: "projects/new", owner: l.owner, repo: l.repo, source: l.source }
  | GoLink(l) => { path: l.path, owner: "", repo: "", source: l.source }
}
pure def lawARepositoryLinkOpensTheFormWithItsRepository(source: str, owner: str, repo: str): bool = and {
  forward(ListLink({ owner: owner, repo: repo })) == { path: "projects/new", owner: owner, repo: repo, source: "list" },
  forward(BetLink({ source: source, owner: owner, repo: repo })) == { path: "projects/new", owner: owner, repo: repo, source: source },
}
pure def lawAPageLinkKeepsItsPageAndSource(source: str, path: str): bool =
  forward(GoLink({ source: source, path: path })) == { path: path, owner: "", repo: "", source: source }
```

### The blog addresses are unknown to the shell

`/blog`, a post at `/blog/<slug>`, and the publishing tools at
`/blog/manage`, `/blog/manage/new` and `/blog/manage/<id>` name no route
kind. The shell opens the unknown route for each, and the frontend shows the
[blog page](../frontend/blog.md) the address names instead of the not-found
page.

```quint
pure def lawBlogAddressesAreUnknownToTheShell(segments: List[str], withX: bool, securitySettings: bool): bool =
  (segments.nthOr(0, "") == "blog" and segments.length() <= 3) implies parse(segments, withX, securitySettings).kind == Unknown
```

### Every kind of page can be reached

Each route kind, the home page and the unknown page included, is opened by
some address.

```quint
pure def sometimesHome(s: Shell): bool = s.route.kind == Home and s.opened > 0
pure def sometimesHowItWorks(s: Shell): bool = s.route.kind == HowItWorks
pure def sometimesSponsors(s: Shell): bool = s.route.kind == Sponsors
pure def sometimesCycleArchive(s: Shell): bool = s.route.kind == CycleArchive
pure def sometimesCycle(s: Shell): bool = s.route.kind == Cycle
pure def sometimesPoints(s: Shell): bool = s.route.kind == Points
pure def sometimesAccount(s: Shell): bool = s.route.kind == Account
pure def sometimesLogin(s: Shell): bool = s.route.kind == Login
pure def sometimesEarnings(s: Shell): bool = s.route.kind == Earnings
pure def sometimesInbox(s: Shell): bool = s.route.kind == Inbox
pure def sometimesAdmin(s: Shell): bool = s.route.kind == Admin
pure def sometimesNewProject(s: Shell): bool = s.route.kind == NewProject
pure def sometimesVettingEvidence(s: Shell): bool = s.route.kind == VettingEvidence
pure def sometimesSecurityCases(s: Shell): bool = s.route.kind == SecurityCases
pure def sometimesProject(s: Shell): bool = s.route.kind == Project
pure def sometimesManageProject(s: Shell): bool = s.route.kind == ManageProject
pure def sometimesProjectSecurity(s: Shell): bool = s.route.kind == SecurityProgram
pure def sometimesUnknown(s: Shell): bool = s.route.kind == Unknown
pure def sometimesProfile(s: Shell): bool = s.route.kind == Profile
pure def sometimesFee(s: Shell): bool = s.route.kind == Fee
pure def sometimesFeeReport(s: Shell): bool = s.route.kind == FeeReport
pure def sometimesRequested(s: Shell): bool = s.route.kind == Requested
pure def sometimesPrizes(s: Shell): bool = s.route.kind == Prizes
pure def sometimesPrize(s: Shell): bool = s.route.kind == Prize
pure def sometimesPrizeNew(s: Shell): bool = s.route.kind == PrizeNew
pure def sometimesFundProject(s: Shell): bool = s.route.kind == FundProject
pure val segmentsValues = Set(
  List("fee", "octocat", "slop", "7"), List("fee", "report", "sc_abcdefgh"), List("fee", "report"), List("fee", "octocat", "slop"),
  List(), List("points"), List("wallet"), List("security"), List("cycles"), List("how-it-works"), List("projects"),
  List("projects", "new"), List("projects", "slop"), List("projects", "slop", "manage"), List("projects", "slop", "security"),
  List("projects", "slop", "fund"),
  List("projects", "slop", "awards"), List("projects", "new", "funding"), List("admin", "applications", "7"),
  List("contributors", "octocat"), List("cycles", "slop", "2026-11"), List("cycles", "slop"), List("projects", ""),
  List("requested"), List("requested", "x"), List("login"), List("earnings"), List("inbox"), List("vetting-evidence"),
  List("sponsors"), List("account"), List("admin"), List("verification"), List("record"),
  List("prizes"), List("prizes", "new"), List("prizes", "pz_1"), List("prizes", "pz_1", "x"), List("prize-pots"),
  List("blog"), List("blog", "how-slop-works"), List("blog", "manage"), List("blog", "manage", "new"))
```
