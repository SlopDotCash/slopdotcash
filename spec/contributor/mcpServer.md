# Model Context Protocol server

PRD section 4 "Skill source and installation". The Streamable HTTP Model
Context Protocol endpoint at `/mcp` serves JSON-RPC 2.0 requests for coding
agent clients with four read-only tools: `find_funded_work`,
`get_project_skill`, `check_earnings` and `check_points`. Public discovery and
skill tools read only the live public projections from
[publication](./publication.md). Earnings and Points reads require a verified
contributor session cookie, a signed contributor bearer token or a personal
[agent key](./agentKey.md), and never leak private data to unauthenticated
callers. The human-check tool waits for its own product. This library models the transport, tool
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
`check_points` (authenticated). Every tool is read-only. Caller identity comes
strictly from HTTP credentials and never from tool arguments: when an
`Authorization` header is present, only a valid contributor Bearer token or an
accepted personal [agent key](./agentKey.md) authenticates the caller, and an
invalid or non-Bearer header never falls back to a session cookie. Once the
transport admits the request, a valid contributor session cookie authenticates
the caller when no `Authorization` header is present. An unauthenticated
`check_earnings` or `check_points` call is refused with HTTP 401 and
`private, no-store` without reading private data.

```quint
type McpTool = FindFundedWork | GetProjectSkill | CheckEarnings | CheckPoints | UnknownTool
type McpAuthHeader = NoAuthHeader | ValidBearer | ValidAgentKey | InvalidBearer
type McpCookieSession = NoCookieSession | ValidCookieSession
type McpCallerAuth = AuthNone | AuthBearer | AuthAgentKey | AuthSession | AuthInvalidBearer
type McpToolDecision = AllowPublic | AllowAuthenticated | RefuseUnauthenticated | RefuseInvalidTool
pure def toolRequiresAuth(tool: McpTool): bool = tool == CheckEarnings or tool == CheckPoints
pure def toolKnown(tool: McpTool): bool = tool != UnknownTool
pure def toolReadOnly(tool: McpTool): bool = toolKnown(tool)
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

### check_points answers only the caller's own accepted-work Points, this month provisional and one closed month final

`check_points` takes one optional argument, `period` (`YYYY-MM`); any other
argument, including one naming an account, is refused as invalid params. The
caller is the authenticated account of the request and nobody else. The
answer gives the caller's accepted-work Points for the current UTC month,
marked `provisional`, and for the named month, or without one the latest
closed month, marked `final`, each with its total and one line per project. A
named month that is the current month or later is refused as invalid params.
Each project's figure is the month's net weight of the
[reward weights](../points/rewardWeights.md) rule "A month's net weight is its
accepted-work credit less its applied debits", read from the latest Points
revisions of the caller's own records through an index on the record's actor,
never by scanning every revision. The lifetime total is the sum of those
monthly net weights over every month. The answer states when the journal it
read was generated (`observedAt`, `null` before the first batch) and is sent
`private, no-store`. A read that fails answers a tool error and no figures.

```quint
type PointsMonthStatus = Provisional | Final
type ClosedMonthChoice = ClosedPointsMonth({ period: int }) | ClosedMonthRefused
pure def pointsMonthStatus(period: int, nowPeriod: int): PointsMonthStatus = if (period < nowPeriod) Final else Provisional
pure def closedMonthFor(named: bool, period: int, nowPeriod: int): ClosedMonthChoice =
  if (not(named)) ClosedPointsMonth({ period: nowPeriod - 1 })
  else if (period >= 0 and period < nowPeriod) ClosedPointsMonth({ period: period })
  else ClosedMonthRefused
pure def projectPointsTotal(points: List[int]): int = points.foldl(0, (acc, x) => acc + x)
pure def lawCurrentMonthIsProvisional(nowPeriod: int): bool = pointsMonthStatus(nowPeriod, nowPeriod) == Provisional
pure def lawClosedMonthIsFinal(named: bool, period: int, nowPeriod: int): bool =
  val chosen = closedMonthFor(named, period, nowPeriod)
  match chosen {
    | ClosedPointsMonth(m) => m.period < nowPeriod and pointsMonthStatus(m.period, nowPeriod) == Final
    | ClosedMonthRefused => named
  }
pure def lawCurrentOrLaterMonthRefused(period: int, nowPeriod: int): bool =
  period >= nowPeriod implies closedMonthFor(true, period, nowPeriod) == ClosedMonthRefused
pure def lawTotalIsTheSumOfProjects(first: int, second: int): bool =
  projectPointsTotal(List(first, second)) == first + second
pure val periodValues = Set(-1, 0, 4, 5, 6)
pure val nowPeriodValues = Set(0, 5)
pure val namedValues = Set(true, false)
```
