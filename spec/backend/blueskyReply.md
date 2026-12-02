# Reply from a project's page with a Bluesky sign-in

Operator decision, 2 December 2026 (project social feed, step 2b): a visitor
to a [feed project's](./projectFeed.md) page who has a Bluesky account can
sign in with Bluesky and reply to the project's posts without leaving Slop.
The reply is an ordinary Bluesky post from the visitor's own account. No Slop
or GitHub account is needed, and the trial is Charter alone, like the feed.

The backend runs the whole flow, so a visitor's browser never calls Bluesky.
Slop is a confidential OAuth client whose metadata is served at
`GET /oauth/bluesky/client-metadata.json`; that address is its client
identifier. Every request to Bluesky from the pushed authorization request on
carries a proof of possession of a key made for that sign-in alone, and is
sent again exactly once when Bluesky asks for a fresh nonce. The only hosts
the server calls are `bsky.social`, `plc.directory`, `public.api.bsky.app`
and a data server under `host.bsky.network`; each call has a byte limit and a
deadline and follows no redirect.

The Bluesky session is separate from the Slop member session. Its cookie is
an opaque random value of which only the SHA-256 is stored. The access token,
the refresh token and the session's proof key are stored encrypted (AES-GCM)
under a key derived from a deployment secret and are never logged or returned.

## Story: Reply to a project's post from its page

> As a visitor with a Bluesky account, I want to sign in with Bluesky on a
> project's page and reply to its posts there, so that I can join the
> conversation without leaving for bsky.app.

### The feature is on only when its setting says on and both secrets are present

One deployment setting, `BLUESKY_REPLY`, turns the feature on, and it is off
in every reviewed configuration. A missing or malformed client signing key or
storage key leaves it off. While it is off the client metadata, the start,
the callback, the session and the reply routes all answer not found.

```quint
type ReplyRoute = ReplyRouteServed | ReplyRouteNotFound
pure def replyOn(setting: str, clientKey: bool, storeKey: bool): bool =
  setting == "on" and clientKey and storeKey
pure def replyRoute(setting: str, clientKey: bool, storeKey: bool): ReplyRoute =
  if (replyOn(setting, clientKey, storeKey)) ReplyRouteServed else ReplyRouteNotFound
pure def lawAMissingSecretIsOff(setting: str, clientKey: bool, storeKey: bool): bool =
  not(clientKey and storeKey) implies replyRoute(setting, clientKey, storeKey) == ReplyRouteNotFound
pure def lawOnlyTheWordOnTurnsItOn(setting: str, clientKey: bool, storeKey: bool): bool =
  setting != "on" implies replyRoute(setting, clientKey, storeKey) == ReplyRouteNotFound
pure def lawOnWithBothSecretsIsServed(clientKey: bool, storeKey: bool): bool =
  (clientKey and storeKey) iff replyRoute("on", clientKey, storeKey) == ReplyRouteServed
pure val settingValues = Set("on", "off", "")
```

### A sign-in asks bsky.social for permission to create posts and nothing else

The flow starts at the `bsky.social` authorization server, where the person
types their own handle. The scope is exactly the one below: no likes, no
deletes, no profile and no messages. If Bluesky refuses that scope the
sign-in fails; no wider scope is ever asked for in its place. Every
space-separated part of the scope asked must be in the scope Bluesky grants,
at sign-in and at every refresh: a shorter grant fails the sign-in and ends
the session at a refresh.

```quint
pure val blueskyIssuer = "https://bsky.social"
pure val blueskyScope = "atproto repo:app.bsky.feed.post?action=create"
pure def scopeAsked(refused: bool): str = if (refused) "" else blueskyScope
pure def lawARefusedScopeIsNeverWidened(refused: bool): bool =
  scopeAsked(refused) == blueskyScope or scopeAsked(refused) == ""
type ScopeGrant = ScopeGrantAccepted | ScopeGrantShort
pure def scopeGrant(missingParts: int): ScopeGrant = if (missingParts == 0) ScopeGrantAccepted else ScopeGrantShort
pure def lawOnlyAGrantWithEveryAskedPartIsAccepted(missingParts: int): bool =
  (scopeGrant(missingParts) == ScopeGrantAccepted) iff missingParts == 0
pure val missingPartsValues = Set(0, 1, 2)
```

### A sign-in flow lives ten minutes and only the browser that started it finishes it

A start stores the flow under the SHA-256 of its `state`, with the SHA-256 of
a capability kept in a per-flow browser cookie. The callback claims the flow
by deleting it, so a replayed callback finds nothing. A callback without the
flow's cookie, with another flow's cookie, or after ten minutes is refused
and signs nobody in.

```quint
type FlowClaim = FlowClaimed | FlowRefused
pure val flowSeconds = 10 * 60
pure def flowClaim(found: bool, browserMatches: bool, now: int, expiresAt: int): FlowClaim =
  if (found and browserMatches and now < expiresAt) FlowClaimed else FlowRefused
pure def lawACallbackWithoutTheBrowserCookieIsRefused(found: bool, now: int, expiresAt: int): bool =
  flowClaim(found, false, now, expiresAt) == FlowRefused
pure def lawAnExpiredFlowIsRefused(found: bool, browserMatches: bool, startedAt: int, now: int): bool =
  now >= startedAt + flowSeconds implies flowClaim(found, browserMatches, now, startedAt + flowSeconds) == FlowRefused
pure def lawAClaimedFlowIsGone(browserMatches: bool, now: int, expiresAt: int): bool =
  flowClaim(false, browserMatches, now, expiresAt) == FlowRefused
pure val nowValues = Set(0, 10, 599, 600, 700)
pure val startedAtValues = Set(0, 10)
pure val expiresAtValues = Set(0, 600, 610)
```

### Only a did:plc account whose data server names bsky.social as its single authorization server is signed in

After the token answer the server resolves the account's identifier at
`plc.directory`, takes its data server, which must be under
`host.bsky.network`, reads that server's protected-resource metadata and
requires exactly one authorization server, `https://bsky.social`. Any other
account is refused with a plain message and keeps the link to Bluesky. The
handle shown is the one in the account's identity document when Bluesky's
public API resolves that handle back to the same account; otherwise the
identifier is shown.

```quint
pure def identityAccepted(plc: bool, dataServerListed: bool, serverCount: int, firstServer: str): bool =
  plc and dataServerListed and serverCount == 1 and firstServer == blueskyIssuer
pure def shownHandle(handle: str, did: str, confirmed: bool): str = if (confirmed) handle else did
pure def lawAnotherAuthorizationServerIsRefused(plc: bool, dataServerListed: bool, serverCount: int, firstServer: str): bool =
  firstServer != blueskyIssuer implies not(identityAccepted(plc, dataServerListed, serverCount, firstServer))
pure def lawSeveralAuthorizationServersAreRefused(plc: bool, dataServerListed: bool, serverCount: int): bool =
  serverCount != 1 implies not(identityAccepted(plc, dataServerListed, serverCount, blueskyIssuer))
pure def lawOnlyAPlcAccountOnAListedDataServerIsAccepted(plc: bool, dataServerListed: bool): bool =
  identityAccepted(plc, dataServerListed, 1, blueskyIssuer) iff (plc and dataServerListed)
pure def lawAnUnconfirmedHandleShowsTheIdentifier(handle: str, did: str): bool = shownHandle(handle, did, false) == did
pure val firstServerValues = Set("https://bsky.social", "https://pds.example", "")
pure val serverCountValues = Set(0, 1, 2)
```

### A session lives at most fourteen days and ends at sign-out or a refused refresh

Signing out deletes the session and clears its cookie. A refresh that
Bluesky refuses, or that grants less than the scope asked, deletes the
session too. When the account's data server refuses a reply's access token
(an answer that only asks for a fresh nonce is not a refusal), the server
refreshes the token once, whatever its stated end, and sends the reply once
more. The session is deleted only when that refresh is refused or the data
server refuses the refreshed token too: then the grant behind the session is
gone. A refresh that merely could not run leaves the session and asks the
visitor to try again. A completed sign-in replaces any session the same
browser already had, which is deleted. A refresh never moves the session's
end.

```quint
pure val sessionSeconds = 14 * 24 * 60 * 60
pure def sessionEnd(signedInAt: int): int = signedInAt + sessionSeconds
pure def sessionLive(found: bool, now: int, endsAt: int): bool = found and now < endsAt
pure def lawASessionEndsWithinFourteenDays(signedInAt: int, now: int): bool =
  now >= signedInAt + sessionSeconds implies not(sessionLive(true, now, sessionEnd(signedInAt)))
pure def lawADeletedSessionIsNotLive(now: int, endsAt: int): bool = not(sessionLive(false, now, endsAt))
type TokenRefusal = TokenRefusalRetried | TokenRefusalEnded
pure def tokenRefusal(refreshRefused: bool, retryRefused: bool): TokenRefusal =
  if (refreshRefused or retryRefused) TokenRefusalEnded else TokenRefusalRetried
pure def lawARefusedTokenEndsTheSessionOnlyAfterARefusedRefreshOrRetry(refreshRefused: bool, retryRefused: bool): bool =
  (tokenRefusal(refreshRefused, retryRefused) == TokenRefusalEnded) iff (refreshRefused or retryRefused)
pure val signedInAtValues = Set(0, 10)
pure val endsAtValues = Set(0, 600, 1209610)
```

### An expired access token is refreshed by the one request that wins a conditional write

Access tokens are refreshed on demand at reply time, and a refresh token can
be used once. A request that finds the access token within thirty seconds of
its end claims the refresh with one conditional write on the version it
read; only the winner calls Bluesky. A loser reads the session again and
either finds the fresh token or asks the visitor to try again.

```quint
type RefreshTurn = RefreshNotNeeded | RefreshWon | RefreshLost
pure val refreshLeadSeconds = 30
pure val refreshClaimSeconds = 30
pure def refreshTurn(now: int, accessEndsAt: int, readVersion: int, storedVersion: int, claimedUntil: int): RefreshTurn =
  if (now + refreshLeadSeconds < accessEndsAt) RefreshNotNeeded
  else if (readVersion == storedVersion and claimedUntil <= now) RefreshWon
  else RefreshLost
pure def lawAStaleReadNeverWins(now: int, accessEndsAt: int, readVersion: int, storedVersion: int, claimedUntil: int): bool =
  readVersion != storedVersion implies refreshTurn(now, accessEndsAt, readVersion, storedVersion, claimedUntil) != RefreshWon
pure def lawAHeldClaimNeverWins(now: int, accessEndsAt: int, readVersion: int, storedVersion: int, claimedUntil: int): bool =
  claimedUntil > now implies refreshTurn(now, accessEndsAt, readVersion, storedVersion, claimedUntil) != RefreshWon
pure def lawAFreshTokenIsNotRefreshed(now: int, readVersion: int, storedVersion: int, claimedUntil: int): bool =
  refreshTurn(now, now + refreshLeadSeconds + 1, readVersion, storedVersion, claimedUntil) == RefreshNotNeeded
pure val accessEndsAtValues = Set(0, 30, 631, 700)
pure val claimedUntilValues = Set(0, 600, 630)
pure val readVersionValues = Set(1, 2)
pure val storedVersionValues = Set(1, 2)
```

### Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters

The text is plain. Line endings become line feeds, tabs become spaces and
the ends are trimmed; a text that then holds a control, formatting, private
use or direction character is refused, never silently changed. Links are not
turned into facets, and there are no mentions and no images.

```quint
pure val replyGraphemeLimit = 300
pure val replyByteLimit = 3000
pure def replyTextAccepted(graphemes: int, bytes: int, hidden: bool): bool =
  graphemes >= 1 and graphemes <= replyGraphemeLimit and bytes <= replyByteLimit and not(hidden)
pure def lawAnEmptyReplyIsRefused(bytes: int, hidden: bool): bool = not(replyTextAccepted(0, bytes, hidden))
pure def lawAnOverlongReplyIsRefused(graphemes: int, bytes: int, hidden: bool): bool =
  (graphemes > replyGraphemeLimit or bytes > replyByteLimit) implies not(replyTextAccepted(graphemes, bytes, hidden))
pure def lawAHiddenCharacterIsRefused(graphemes: int, bytes: int): bool = not(replyTextAccepted(graphemes, bytes, true))
pure val graphemesValues = Set(0, 1, 300, 301)
pure val bytesValues = Set(0, 1, 3000, 3001)
```

### An account posts at most five replies in ten minutes and thirty in a day, and an address starts at most ten sign-ins in ten minutes

Each count includes the request being decided. A refused reply still counts
against its account. The counters are keyed by a hash under their own key:
the storage secret yields two keys by HKDF-SHA-256 under the labels
`slop-bluesky-store` (encryption) and `slop-bluesky-rate` (counters), and
neither key does the other's work.

```quint
pure val replyBurstLimit = 5
pure val replyBurstSeconds = 10 * 60
pure val replyDayLimit = 30
pure val replyDaySeconds = 24 * 60 * 60
pure val signInStartLimit = 10
pure val signInStartSeconds = 10 * 60
pure def withinReplyLimits(inTenMinutes: int, inDay: int): bool =
  inTenMinutes <= replyBurstLimit and inDay <= replyDayLimit
pure def signInStartAllowed(starts: int): bool = starts <= signInStartLimit
pure def lawTheSixthReplyInTenMinutesIsRefused(inDay: int): bool = not(withinReplyLimits(replyBurstLimit + 1, inDay))
pure def lawTheThirtyFirstReplyInADayIsRefused(inTenMinutes: int): bool = not(withinReplyLimits(inTenMinutes, replyDayLimit + 1))
pure def lawTheEleventhStartIsRefused(starts: int): bool = starts > signInStartLimit implies not(signInStartAllowed(starts))
pure val inTenMinutesValues = Set(1, 5, 6)
pure val inDayValues = Set(1, 30, 31)
pure val startsValues = Set(1, 10, 11)
```

### A reply goes only to a top-level post now in a listed project's feed

The browser sends the project, the address of the post it was shown and the
text. The server reads the project's feed from Bluesky's public API itself
and replies only to one of the posts the feed shows now, the project
account's own post or a post it reposted, and only when that post is not
itself a reply to another post, so the reply's root and parent are that same
post. A reposted reply still shows in the feed and cannot be replied to from
the page. Slop is never a general posting relay. The route answers the
new post's address, and the page shows the reply at once; it appears for
everyone when the cached feed is next read.

```quint
import projectFeed.* from "./projectFeed"
type ReplyAnswer = ReplyPosted | ReplyNoFeed | ReplySignedOut | ReplyTextRefused | ReplyLimited | ReplyPostNotInFeed | ReplyUnavailable
type ReplyAsk = { projectId: str, projectServed: bool, signedIn: bool, textAccepted: bool, withinLimits: bool, postInFeed: bool, written: bool }
pure def replyAnswer(ask: ReplyAsk): ReplyAnswer =
  if (not(hasFeed(ask.projectId)) or not(ask.projectServed)) ReplyNoFeed
  else if (not(ask.signedIn)) ReplySignedOut
  else if (not(ask.textAccepted)) ReplyTextRefused
  else if (not(ask.withinLimits)) ReplyLimited
  else if (not(ask.postInFeed)) ReplyPostNotInFeed
  else if (ask.written) ReplyPosted else ReplyUnavailable
pure def lawAReplyIsPostedOnlyToAFeedPostOfAListedProject(ask: ReplyAsk): bool =
  replyAnswer(ask) == ReplyPosted implies (hasFeed(ask.projectId) and ask.projectServed and ask.signedIn
    and ask.textAccepted and ask.withinLimits and ask.postInFeed and ask.written)
pure def lawAPostOutsideTheFeedIsNeverRepliedTo(ask: ReplyAsk): bool =
  replyAnswer({ ...ask, postInFeed: false }) != ReplyPosted
pure def lawAnUnlistedProjectTakesNoReply(ask: ReplyAsk): bool =
  not(hasFeed(ask.projectId)) implies replyAnswer(ask) == ReplyNoFeed
pure def replyTarget(shownInFeed: bool, isAReply: bool): bool = shownInFeed and not(isAReply)
pure def lawOnlyATopLevelPostIsATarget(shownInFeed: bool, isAReply: bool): bool =
  replyTarget(shownInFeed, isAReply) iff (shownInFeed and not(isAReply))
pure def lawAReplyIsNeverATarget(shownInFeed: bool): bool = not(replyTarget(shownInFeed, true))
pure val askValues = Set(
  { projectId: "charter", projectServed: true, signedIn: true, textAccepted: true, withinLimits: true, postInFeed: true, written: true },
  { projectId: "charter", projectServed: true, signedIn: true, textAccepted: true, withinLimits: true, postInFeed: true, written: false },
  { projectId: "charter", projectServed: true, signedIn: true, textAccepted: true, withinLimits: true, postInFeed: false, written: true },
  { projectId: "charter", projectServed: true, signedIn: true, textAccepted: true, withinLimits: false, postInFeed: true, written: true },
  { projectId: "charter", projectServed: true, signedIn: true, textAccepted: false, withinLimits: true, postInFeed: true, written: true },
  { projectId: "charter", projectServed: true, signedIn: false, textAccepted: true, withinLimits: true, postInFeed: true, written: true },
  { projectId: "charter", projectServed: false, signedIn: true, textAccepted: true, withinLimits: true, postInFeed: true, written: true },
  { projectId: "slopdotcash", projectServed: true, signedIn: true, textAccepted: true, withinLimits: true, postInFeed: true, written: true })
```

### A reply never changes points, standings or pay, and Slop stores no reply text

The stored account data is the account's identifier, its handle, its data
server, the encrypted tokens and timestamps, deleted at sign-out or expiry.
The reply itself lives on Bluesky alone.

```quint
pure val storedAccountFields: List[str] = List("did", "handle", "dataServer", "sealedTokens", "createdAt", "expiresAt")
pure def pointsAfterReply(points: int): int = points
pure def lawAReplyLeavesPointsUnchanged(points: int): bool = pointsAfterReply(points) == points
pure def lawNoReplyTextIsStored(stored: str): bool = stored == "text" implies not(storedAccountFields.includes(stored))
pure val storedValues = Set("text", "did", "handle")
```
