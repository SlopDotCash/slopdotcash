# Personal agent key

PRD section 4 "Skill source and installation" and the owner's request of
6 December 2026 that members find work and check their Points and earnings
from inside their agent. A stock MCP client cannot send the site's session
cookie, and the contributor bearer from the
[session exchange](./sessionExchange.md) lasts ten minutes. A signed-in member
may therefore hold one personal, revocable, read-only agent key, which a
stock client sends as `Authorization: Bearer <key>` to the
[MCP server](./mcpServer.md). The key is modeled on the security read key of
[privacy](../security/privacy.md) and confers no role of its own. This machine
is the key life cycle of one account; each request it is presented on is the
`present` event.

## Story: Connect an agent with a personal read key

> As a member, I want to give my coding agent a key of its own that only
> reads my Points, earnings and claims, so that I can ask my agent about them
> without signing in again every ten minutes, and stop it at any time.

### An account holds at most one agent key in use, and creating one revokes the previous

A signed-in member, with a GitHub website session and never a wallet session,
creates, rotates or revokes their own key at `/api/v1/agent-key` (GET, POST,
DELETE; `apps/contributor/src/agentKey/routes.vibe`). The key is `slop_ag_`
and 43 base64url characters, shown once in the creation answer; only its
SHA-256 is stored (`agent_keys`, migration `0257_agent_keys.sql`). The
creation answer names the key that request created, never a key a concurrent
rotation put in use before the answer was read. Creating a key revokes the
one in use and leaves the new one in use; revoking leaves
none. Creating needs an open account without a participation ban, and revoking
an open account with a key in use. Both routes read the account's closed
state, ban and key in use and apply these guards to them: a ban refuses
creation with 403, no key in use refuses revocation with 404, and a closed
account, whose session already answers as signed out (401), is refused again
with 403 by the guard. A revoked key never returns to use, and every revoked
key is one that was issued, so a new key is never one already revoked. The
status answer gives only the creation and last-use times of the key in use,
never the key; the Agent access section of Settings reads it to show whether a
key is in use and when it was last used, offers rotation instead of creation
while one is, and offers revocation only then.

```quint
type KeyRoute = McpReadTool | McpOtherCall | OtherRoute
type KeyAnswer = NotPresented | KeyAccepted | KeyRefused
type AgentKeys = { owner: int, issued: int, inUse: int, revoked: Set[int], accountOpen: bool, unrestricted: bool,
  presented: int, route: KeyRoute, named: int, answer: KeyAnswer, caller: int, lastUsed: int }
pure val initial: AgentKeys = { owner: 7101, issued: 0, inUse: 0, revoked: Set(), accountOpen: true, unrestricted: true,
  presented: 0, route: OtherRoute, named: 0, answer: NotPresented, caller: 0, lastUsed: 0 }
pure def retired(s: AgentKeys): Set[int] = if (s.inUse > 0) s.revoked.union(Set(s.inUse)) else s.revoked
pure def canCreateKey(s: AgentKeys): bool = s.accountOpen and s.unrestricted
pure def createKey(s: AgentKeys): AgentKeys = { ...s, issued: s.issued + 1, inUse: s.issued + 1, revoked: retired(s) }
pure def canRevokeKey(s: AgentKeys): bool = s.accountOpen and s.inUse > 0
pure def revokeKey(s: AgentKeys): AgentKeys = { ...s, inUse: 0, revoked: retired(s) }
pure def alwaysRevokedKeyNeverInUse(s: AgentKeys): bool = s.inUse == 0 or not(s.revoked.contains(s.inUse))
pure def alwaysKeyInUseWasIssued(s: AgentKeys): bool = s.inUse >= 0 and s.inUse <= s.issued
pure def alwaysRevokedWereIssued(s: AgentKeys): bool = s.revoked.forall(r => r > 0 and r <= s.issued)
pure def stepRevokedStaysRevoked(before: AgentKeys, after: AgentKeys): bool = before.revoked.subseteq(after.revoked)
pure def sometimesRotated(s: AgentKeys): bool = s.inUse > 0 and s.revoked.size() > 0
```

### A key is accepted only on an MCP read tool, only while in use, and only for an open, unrestricted account

A bearer that matches the key's pattern is looked up by its SHA-256 only on
`POST /mcp`, for a tool that requires an authenticated caller
(`check_earnings`, `check_points`); every one of them is read-only. Every other
route, method and tool ignores the key, so it can create, rotate or revoke no
key, write nothing and read nothing else. It is refused when it is not the
account's key in use, when the account is closed or when the account is
restricted by a participation ban. An accepted key acts as exactly its own
account, whatever account a tool argument names (`named`); a refused one acts
as nobody. The model holds this of every reachable state. The program holds it
because the caller is the account of the key's stored row
(`agentKeyCaller`) and the tools refuse any argument but `period`; the model
sees no request, so the story's integration test in
`apps/contributor/test/contributor.test.vibe` checks that binding. Its last use
is recorded at most once an hour.

```quint
pure def agentKeyAccepted(s: AgentKeys, presented: int, route: KeyRoute): bool =
  route == McpReadTool and presented > 0 and presented == s.inUse and not(s.revoked.contains(presented))
  and s.accountOpen and s.unrestricted
pure def canPresent(s: AgentKeys, presented: int, route: KeyRoute, named: int): bool = presented > 0
pure def present(s: AgentKeys, presented: int, route: KeyRoute, named: int): AgentKeys =
  if (agentKeyAccepted(s, presented, route))
    { ...s, presented: presented, route: route, named: named, answer: KeyAccepted, caller: s.owner, lastUsed: presented }
  else { ...s, presented: presented, route: route, named: named, answer: KeyRefused, caller: 0 }
pure def canCloseAccount(s: AgentKeys): bool = s.accountOpen
pure def closeAccount(s: AgentKeys): AgentKeys = { ...s, accountOpen: false }
pure def canRestrictAccount(s: AgentKeys): bool = s.unrestricted
pure def restrictAccount(s: AgentKeys): AgentKeys = { ...s, unrestricted: false }
pure def stepAcceptedOnlyInUse(before: AgentKeys, via: str, after: AgentKeys): bool =
  (via == "present" and after.answer == KeyAccepted) implies
    (after.presented == before.inUse and before.inUse > 0 and not(before.revoked.contains(after.presented))
    and before.accountOpen and before.unrestricted and after.route == McpReadTool and after.caller == before.owner)
pure def alwaysKeyActsOnlyAsItsOwner(s: AgentKeys): bool =
  (s.answer == KeyAccepted implies s.caller == s.owner) and (s.answer != KeyAccepted implies s.caller == 0)
pure def lawKeyOnlyOnMcpReadTools(s: AgentKeys, presented: int, route: KeyRoute): bool =
  agentKeyAccepted(s, presented, route) implies route == McpReadTool
pure def lawRevokedKeyNeverAccepted(s: AgentKeys, presented: int, route: KeyRoute): bool =
  s.revoked.contains(presented) implies not(agentKeyAccepted(s, presented, route))
pure def lawClosedOrRestrictedAccountRefused(s: AgentKeys, presented: int, route: KeyRoute): bool =
  (not(s.accountOpen) or not(s.unrestricted)) implies not(agentKeyAccepted(s, presented, route))
pure def sometimesAccepted(s: AgentKeys): bool = s.answer == KeyAccepted
pure def sometimesAcceptedWhileAnotherIsNamed(s: AgentKeys): bool =
  s.answer == KeyAccepted and s.named > 0 and s.named != s.owner and s.caller == s.owner
pure def sometimesRevokedKeyRefused(s: AgentKeys): bool = s.answer == KeyRefused and s.revoked.contains(s.presented)
pure def sometimesClosedAccountRefused(s: AgentKeys): bool =
  s.answer == KeyRefused and not(s.accountOpen) and s.presented == s.inUse and s.route == McpReadTool
```

### An agent key that fails never falls back to the session cookie, and the refusal says where to get one

When a request to `/mcp` carries an `Authorization` header, only that header
authenticates it: a key that is unknown, revoked or refused is an invalid
bearer, and a session cookie on the same request is not read. The 401 answer
keeps the `WWW-Authenticate: Bearer` challenge and its message says that a
personal agent key is created under Settings, Agent access, at
`/account#agent-access`.

```quint
import mcpServer as M from "./mcpServer"
pure def presentedHeader(s: AgentKeys, presented: int, route: KeyRoute): M::McpAuthHeader =
  if (agentKeyAccepted(s, presented, route)) M::ValidAgentKey else M::InvalidBearer
pure def lawRefusedKeyNeverFallsBackToCookie(s: AgentKeys, presented: int, route: KeyRoute, cookie: M::McpCookieSession): bool =
  not(agentKeyAccepted(s, presented, route)) implies
    not(M::isAuthenticated(M::resolveCallerAuth(presentedHeader(s, presented, route), cookie)))
pure def lawAcceptedKeyIsItsOwnCaller(s: AgentKeys, presented: int, route: KeyRoute, cookie: M::McpCookieSession): bool =
  agentKeyAccepted(s, presented, route) implies M::resolveCallerAuth(presentedHeader(s, presented, route), cookie) == M::AuthAgentKey
```

### Simulation samples

```quint
pure val presentedValues = Set(1, 2, 3)
pure val routeValues = Set(McpReadTool, McpOtherCall, OtherRoute)
pure val namedValues = Set(0, 7101, 7102)
pure val sValues = Set(initial, { ...initial, issued: 2, inUse: 2, revoked: Set(1) }, { ...initial, issued: 1, inUse: 1, accountOpen: false },
  { ...initial, issued: 1, inUse: 1, unrestricted: false }, { ...initial, issued: 1, inUse: 0, revoked: Set(1) })
pure val eval_witness_sometimesRotated = ("createKey", "createKey")
pure val eval_witness_sometimesAccepted = ("createKey", ("present", 1, McpReadTool, 0))
pure val eval_witness_sometimesAcceptedWhileAnotherIsNamed = ("createKey", ("present", 1, McpReadTool, 7102))
pure val eval_witness_sometimesRevokedKeyRefused = ("createKey", "revokeKey", ("present", 1, McpReadTool, 0))
pure val eval_witness_sometimesClosedAccountRefused = ("createKey", "closeAccount", ("present", 1, McpReadTool, 0))
```
