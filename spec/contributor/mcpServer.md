# Model Context Protocol server

PRD section 4 "Skill source and installation". The Streamable HTTP Model
Context Protocol endpoint at `/mcp` serves JSON-RPC 2.0 requests for coding
agent clients with four read-only tools: `find_funded_work`,
`get_project_skill`, `check_earnings` and `check_points`. Public discovery and
skill tools read only the live public projections from
[publication](./publication.md). Earnings and Points reads require a verified
contributor session cookie, a signed contributor bearer token or a personal
[agent key](./agentKey.md), and never leak private data to unauthenticated
callers. No MCP tool opens, claims, delivers, accepts or disputes a human
check (PRD section 5, HC-02). This library models the transport, tool
authorization, cache policy and skill-gating laws; it keeps no state.

## Story: Serve funded work, project skills, and authenticated earnings over MCP

> As an agent operator, I want my coding agent to discover funded projects,
> fetch a cleared project's skill and install instructions, and check my
> signed-in earnings and claim status through one MCP endpoint.

### Only POST JSON requests reach the MCP server and every response is uncached

A request with an `Origin` header must match the endpoint's origin and a
trusted browser origin for the deployment. Local development accepts its
loopback origins. An untrusted origin gets `403 Forbidden` before dispatch
or authentication. A missing `Origin` is allowed for non-browser clients.
After this check, `POST /mcp` with an
`application/json` body proceeds to JSON-RPC dispatch. Every other method
gets `405 Method Not Allowed` with `Allow: POST`. A `POST` without
`application/json` gets `415 Unsupported Media Type`. Every response is
uncached (`no-store` for public responses and transport refusals,
`private, no-store` for authenticated responses and authentication refusals).

```quint
type McpHttpMethod = McpPost | McpOtherMethod
type McpMediaType = McpJson | McpOtherMedia
type McpTransportDecision = McpProceed | McpOriginForbidden | McpMethodNotAllowed | McpUnsupportedMediaType
type McpCachePolicy = McpNoStore | McpPrivateNoStore
pure def mcpTransport(method: McpHttpMethod, media: McpMediaType, originAllowed: bool): McpTransportDecision =
  if (not(originAllowed)) McpOriginForbidden
  else if (method != McpPost) McpMethodNotAllowed
  else if (media != McpJson) McpUnsupportedMediaType
  else McpProceed
pure def mcpTransportStatus(decision: McpTransportDecision): int =
  if (decision == McpProceed) 200
  else if (decision == McpOriginForbidden) 403
  else if (decision == McpMethodNotAllowed) 405
  else 415
pure def lawDisallowedOriginIsForbidden(method: McpHttpMethod, media: McpMediaType): bool =
  mcpTransport(method, media, false) == McpOriginForbidden
  and mcpTransportStatus(mcpTransport(method, media, false)) == 403
pure def lawNonPostIsMethodNotAllowed(media: McpMediaType): bool =
  mcpTransport(McpOtherMethod, media, true) == McpMethodNotAllowed
  and mcpTransportStatus(mcpTransport(McpOtherMethod, media, true)) == 405
pure def lawNonJsonPostIsUnsupportedMediaType(method: McpHttpMethod): bool =
  method == McpPost implies
    (mcpTransport(method, McpOtherMedia, true) == McpUnsupportedMediaType
    and mcpTransportStatus(mcpTransport(method, McpOtherMedia, true)) == 415)
```

### Public tools read only public data and check_earnings requires an authenticated contributor

The server exposes four tools: `find_funded_work` (public),
`get_project_skill` (public), `check_earnings` (authenticated) and
`check_points` (authenticated). Each tool is marked read-only in an explicit
table, and every tool today is; a personal agent key reaches only a tool the
table marks read-only, so a tool that writes would be refused to a key until
the table says otherwise. Caller identity comes
strictly from HTTP credentials and never from tool arguments: when an
`Authorization` header is present, only a valid contributor Bearer token or an
accepted personal [agent key](./agentKey.md) authenticates the caller, and an
invalid or non-Bearer header never falls back to a session cookie. Once the
transport admits the request, a valid contributor session cookie authenticates
the caller when no `Authorization` header is present. A wallet session cookie
authenticates only `check_earnings`, which reads the session's own Payouts
under the [wallet sign-in](../backend/walletSignIn.md) rule "A wallet session
reaches only Payouts, Inbox notices, payout authorization, vault binding
consent, sign-out and the wallet sign-in switch"; `check_points` answers a
wallet session as signed out. An unauthenticated
`check_earnings` or `check_points` call is refused with HTTP 401 and
`private, no-store` without reading private data.

For a reserved award awaiting a delivery queue entry, `check_earnings`
reports `claimed: true` and `claimStatus: "wallet_authorized"` when the
reviewed ordinary vault supports automatic payouts and the contributor
has authorized a wallet on the award's chain and explicitly allowed public
reuse of its current signed claim. An absent or withdrawn choice cannot
make an otherwise unclaimed award appear claimed. The settlement account
checks the project, network, chain and vault before marking that support.
Other awards awaiting a wallet remain unclaimed. A ready outbox entry on an
automatic vault also remains unclaimed without permission to publish the
current signed claim. Readiness alone does not prove consent. The report preserves the
underlying delivery state, transaction evidence and payment status.

```quint
pure def mcpClaimStatus(paid: bool, delivery: str, automaticVault: bool, authorizedChain: bool): str =
  if (paid) "paid"
  else if (delivery == "ready" and automaticVault and not(authorizedChain)) "unclaimed"
  else if (delivery != "needs_wallet") delivery
  else if (automaticVault and authorizedChain) "wallet_authorized"
  else "unclaimed"
pure def lawMcpAutomaticWalletClaim(paid: bool, delivery: str, automaticVault: bool, authorizedChain: bool): bool =
  val status = mcpClaimStatus(paid, delivery, automaticVault, authorizedChain)
  if (paid) status == "paid"
  else if (delivery == "needs_wallet")
    (status == "wallet_authorized" iff (automaticVault and authorizedChain))
      and (status == "unclaimed" iff not(automaticVault and authorizedChain))
  else if (delivery == "ready" and automaticVault and not(authorizedChain)) status == "unclaimed"
  else status == delivery
pure val deliveryValues = Set("needs_wallet", "ready", "held", "submitted", "paid")
type McpTool = FindFundedWork | GetProjectSkill | CheckEarnings | CheckPoints | UnknownTool
type McpAuthHeader = NoAuthHeader | ValidBearer | ValidAgentKey | InvalidBearer
type McpCookieSession = NoCookieSession | ValidCookieSession
type McpCallerAuth = AuthNone | AuthBearer | AuthAgentKey | AuthSession | AuthInvalidBearer
type McpToolDecision = AllowPublic | AllowAuthenticated | RefuseUnauthenticated | RefuseInvalidTool
pure def toolRequiresAuth(tool: McpTool): bool = tool == CheckEarnings or tool == CheckPoints
pure def toolKnown(tool: McpTool): bool = tool != UnknownTool
pure def toolReadOnly(tool: McpTool): bool = match tool {
  | FindFundedWork => true
  | GetProjectSkill => true
  | CheckEarnings => true
  | CheckPoints => true
  | UnknownTool => false
}
pure def toolAdmitsWalletSession(tool: McpTool): bool = match tool {
  | CheckEarnings => true
  | _ => false
}
pure def resolveCallerAuth(authHeader: McpAuthHeader, cookie: McpCookieSession): McpCallerAuth =
  if (authHeader == ValidBearer) AuthBearer
  else if (authHeader == ValidAgentKey) AuthAgentKey
  else if (authHeader == InvalidBearer) AuthInvalidBearer
  else if (cookie == ValidCookieSession) AuthSession
  else AuthNone
pure def isAuthenticated(auth: McpCallerAuth): bool = auth == AuthBearer or auth == AuthAgentKey or auth == AuthSession
pure def toolDecision(tool: McpTool, auth: McpCallerAuth): McpToolDecision =
  if (not(toolKnown(tool))) RefuseInvalidTool
  else if (not(toolRequiresAuth(tool))) AllowPublic
  else if (isAuthenticated(auth) and (auth != AuthAgentKey or toolReadOnly(tool))) AllowAuthenticated
  else RefuseUnauthenticated
pure def mcpCachePolicy(decision: McpToolDecision): McpCachePolicy =
  if (decision == AllowAuthenticated or decision == RefuseUnauthenticated) McpPrivateNoStore else McpNoStore
pure def lawCheckEarningsRequiresAuthentication(auth: McpCallerAuth): bool =
  (toolDecision(CheckEarnings, auth) == AllowAuthenticated) iff isAuthenticated(auth)
pure def lawUnauthenticatedCheckEarningsRefused(auth: McpCallerAuth): bool =
  not(isAuthenticated(auth)) implies toolDecision(CheckEarnings, auth) == RefuseUnauthenticated
pure def lawInvalidBearerNeverFallsBackToCookie(cookie: McpCookieSession): bool =
  val resolved = resolveCallerAuth(InvalidBearer, cookie)
  resolved == AuthInvalidBearer and not(isAuthenticated(resolved))
pure def lawPublicToolsNeverNeedAuth(tool: McpTool, auth: McpCallerAuth): bool =
  (tool == FindFundedWork or tool == GetProjectSkill) implies toolDecision(tool, auth) == AllowPublic
pure def lawUnknownToolAlwaysRefused(auth: McpCallerAuth): bool =
  toolDecision(UnknownTool, auth) == RefuseInvalidTool
pure def lawAuthenticatedResponsesArePrivateNoStore(auth: McpCallerAuth): bool =
  mcpCachePolicy(toolDecision(CheckEarnings, auth)) == McpPrivateNoStore
pure def lawCheckPointsRequiresAuthentication(auth: McpCallerAuth): bool =
  ((toolDecision(CheckPoints, auth) == AllowAuthenticated) iff isAuthenticated(auth))
  and mcpCachePolicy(toolDecision(CheckPoints, auth)) == McpPrivateNoStore
pure def lawAgentKeyReachesOnlyReadOnlyTools(tool: McpTool): bool =
  toolDecision(tool, AuthAgentKey) == AllowAuthenticated implies (toolReadOnly(tool) and toolRequiresAuth(tool))
pure def lawWalletSessionReadsOnlyEarnings(tool: McpTool): bool =
  toolAdmitsWalletSession(tool) implies tool == CheckEarnings
```

### find_funded_work takes one optional paysIn argument and refuses any other

`find_funded_work` with no argument answers the whole discovery list. With
`paysIn` set to `stablecoin`, `project-token`, `external-prize` or
`security-award` it keeps the rows whose `pays_in` is that value, by the
publication rule "Each discovery row says what the project pays in, and a
reader may ask for stablecoin pools only". Another argument, or another value,
answers JSON-RPC `-32602` and lists nothing.

```quint
type PaysInArgument = NoPaysIn | KnownPaysIn | UnknownPaysIn
pure def fundedWorkArgumentsAccepted(paysIn: PaysInArgument, otherArguments: int): bool =
  otherArguments == 0 and paysIn != UnknownPaysIn
pure def lawUnknownArgumentRefused(paysIn: PaysInArgument, otherArguments: int): bool =
  otherArguments > 0 implies not(fundedWorkArgumentsAccepted(paysIn, otherArguments))
pure def lawNoArgumentStillAccepted(paysIn: PaysInArgument): bool =
  paysIn == NoPaysIn implies fundedWorkArgumentsAccepted(paysIn, 0)
```

### Project skill and discovery reads through MCP obey the exact publication gate

`find_funded_work` serves only projects that pass `discoverable` in
[publication](./publication.md). `get_project_skill` serves a project's
rendered `SKILL.md` and install instructions only when `artifactAnswer` for
`SkillArtifactRoute` returns `Served` (listed, published skill fields, current
`ClearanceCleared` admission clearance, and verified template bytes).

```quint
import publication as P from "./publication"
pure def mcpSkillServed(known: P::ArtifactFacts): bool =
  P::artifactAnswer(P::SkillArtifactRoute, known) == P::Served
pure def lawMcpSkillMatchesPublicationGate(known: P::ArtifactFacts): bool =
  mcpSkillServed(known) iff P::artifactAnswer(P::SkillArtifactRoute, known) == P::Served
pure def lawMcpSkillRequiresClearanceAndVerifiedTemplate(known: P::ArtifactFacts): bool =
  mcpSkillServed(known) implies
    known.skillFields and known.clearance == P::ClearanceCleared and known.templateLoaded and known.templateVerified
pure def lawMcpDiscoveryMatchesPublicationDiscovery(known: P::ArtifactFacts): bool =
  P::discoverable(known) implies
    known.active and known.skillFields and known.clearance == P::ClearanceCleared
    and known.monthListing == P::ListedThisMonth and known.intake != P::IntakePaused
```

## Story: Answer a member's Points questions from inside the agent

> As a member, I want to ask my agent "How many Points do I have this
> month?" and "How many did I earn last month?" and get my own figures, by
> project, without opening the website.

### check_points answers only the caller's own reward weights, this month provisional and one closed month as its verified ledger shows it

`check_points` takes one optional argument, `period` (`YYYY-MM`); any other
argument, including one naming an account, is refused as invalid params. The
caller is the authenticated account of the request and nobody else. The route
chooses both months in one place from its clock: the current UTC month, and
the named month or, without one, the month before the current one. A named
month that is the current month or later is refused as invalid params.

For the current month each project's line is the caller's weight under the
[reward weights](../points/rewardWeights.md) rules "A month's net weight is
its accepted-work credit less its applied debits" and "Payout exclusions
cover whole months and leave every other weight unchanged", from the caller's
own latest revisions dated from the project's reward start; it is marked
`provisional`. For the closed month each project's line is the caller's weight
in that project's closed-month ledger, the `ClosedMonth` read the monthly
proposal uses, which also applies the reward start, complete source coverage
and held pull requests. The month is marked `closed` when every project the
caller has records in that month has a verified ledger, and `incomplete`
otherwise: the projects without one are named in `unverified` and left out of
the total. Neither mark claims the month is frozen: under "One month's weights
follow the journal until settlement freezes them" a later correction can still
change a closed figure. A project outside the registry has no line. Each total
is the sum of its project lines. The caller's records are read by their actor
and month, and each closed ledger by its project and month, through indexes,
never by scanning every revision. There is no lifetime total, because no
published Points total exists to read it from. The answer states when the
journal it read was generated (`observedAt`, `null` before the first batch)
and is sent `private, no-store`. A read that fails answers a tool error and no
figures.

```quint
type PointsMonthStatus = Provisional | Closed | Incomplete
type ClosedMonthChoice = ClosedPointsMonth({ period: int }) | ClosedMonthRefused
pure val currentMonthStatus: PointsMonthStatus = Provisional
pure def closedMonthStatus(unverified: int): PointsMonthStatus = if (unverified > 0) Incomplete else Closed
pure def closedMonthFor(named: bool, period: int, nowPeriod: int): ClosedMonthChoice =
  if (not(named)) ClosedPointsMonth({ period: nowPeriod - 1 })
  else if (period >= 0 and period < nowPeriod) ClosedPointsMonth({ period: period })
  else ClosedMonthRefused
pure def projectPointsTotal(points: List[int]): int = points.foldl(0, (acc, x) => acc + x)
pure def lawChosenMonthIsClosed(named: bool, period: int, nowPeriod: int): bool =
  val chosen = closedMonthFor(named, period, nowPeriod)
  match chosen {
    | ClosedPointsMonth(m) => m.period < nowPeriod
    | ClosedMonthRefused => named
  }
pure def lawCurrentOrLaterMonthRefused(period: int, nowPeriod: int): bool =
  period >= nowPeriod implies closedMonthFor(true, period, nowPeriod) == ClosedMonthRefused
pure def lawUnverifiedProjectMakesMonthIncomplete(unverified: int): bool =
  (closedMonthStatus(unverified) == Closed) iff (unverified <= 0)
pure def lawClosedMonthIsNeverProvisional(unverified: int): bool =
  closedMonthStatus(unverified) != currentMonthStatus
pure val periodValues = Set(-1, 0, 4, 5, 6)
pure val nowPeriodValues = Set(0, 5)
pure val namedValues = Set(true, false)
pure val unverifiedValues = Set(0, 1, 2)
```
