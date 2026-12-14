# Model Context Protocol server

PRD section 4 "Skill source and installation". The Streamable HTTP Model
Context Protocol endpoint at `/mcp` serves JSON-RPC 2.0 requests for coding
agent clients with three initial read-only tools: `find_funded_work`,
`get_project_skill` and `check_earnings`. Public discovery and skill tools
read only the live public projections from [publication](./publication.md).
Earnings reads require a verified contributor session cookie or signed bearer
token and never leak private data to unauthenticated callers. The human-check
tool waits for its own product. This library models the transport, tool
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

The server exposes three tools: `find_funded_work` (public),
`get_project_skill` (public) and `check_earnings` (authenticated). Caller
identity comes strictly from HTTP credentials and never from tool arguments:
when an `Authorization` header is present, only a valid contributor Bearer
token authenticates the caller and an invalid or non-Bearer header never falls
back to a session cookie. Once the transport admits the request, a valid
contributor session cookie authenticates the caller when no `Authorization`
header is present. An unauthenticated `check_earnings` call is refused with
HTTP 401 and `private, no-store` without reading private earnings data.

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
type McpTool = FindFundedWork | GetProjectSkill | CheckEarnings | UnknownTool
type McpAuthHeader = NoAuthHeader | ValidBearer | InvalidBearer
type McpCookieSession = NoCookieSession | ValidCookieSession
type McpCallerAuth = AuthNone | AuthBearer | AuthSession | AuthInvalidBearer
type McpToolDecision = AllowPublic | AllowAuthenticated | RefuseUnauthenticated | RefuseInvalidTool
pure def toolRequiresAuth(tool: McpTool): bool = tool == CheckEarnings
pure def toolKnown(tool: McpTool): bool = tool != UnknownTool
pure def resolveCallerAuth(authHeader: McpAuthHeader, cookie: McpCookieSession): McpCallerAuth =
  if (authHeader == ValidBearer) AuthBearer
  else if (authHeader == InvalidBearer) AuthInvalidBearer
  else if (cookie == ValidCookieSession) AuthSession
  else AuthNone
pure def isAuthenticated(auth: McpCallerAuth): bool = auth == AuthBearer or auth == AuthSession
pure def toolDecision(tool: McpTool, auth: McpCallerAuth): McpToolDecision =
  if (not(toolKnown(tool))) RefuseInvalidTool
  else if (not(toolRequiresAuth(tool))) AllowPublic
  else if (isAuthenticated(auth)) AllowAuthenticated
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
