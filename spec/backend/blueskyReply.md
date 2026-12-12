# Reply from a project's page with a Bluesky sign-in

Operator decision, 2 December 2026 (project social feed, step 2b): a visitor
to a [feed project's](./projectFeed.md) page who has a Bluesky account can
sign in with Bluesky and reply to the project's posts without leaving Slop.
The reply is an ordinary Bluesky post from the visitor's own account. No Slop
or GitHub account is needed. Operator decision, 2 December 2026: the trial is
paused, the feed list is empty and `BLUESKY_REPLY` is off in production, so
every start and reply is refused until a project is put back on the list.

The backend runs the whole flow, so a visitor's browser never calls Bluesky
or the account's own server. Slop is a confidential OAuth client whose
metadata is served at `GET /oauth/bluesky/client-metadata.json`; that address
is its client identifier. Every request to an authorization server from the
pushed authorization request on carries a proof of possession of a key made
for that sign-in alone, and is sent again exactly once when that server asks
for a fresh nonce. Each server's nonce is kept apart from every other
server's. Operator decision, 2 December 2026: the sign-in works for an
account hosted on any atproto server, not only on bsky.social, so that
accounts on servers such as Tangled's can reply too.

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
storage key leaves it off. While it is off the start, the callback, the
session and the reply routes all answer not found, and so does the client
metadata unless the [Tangled account link](./tangledLink.md) is on.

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

### A sign-in asks the account's own authorization server for permission to create posts and nothing else

The visitor types their handle (or account identifier) on the page, and the
flow starts at the one authorization server the account's own data server
names, with that handle as the login hint, so the person signs in where
their account lives. The scope is exactly the one below: no likes, no
deletes, no profile and no messages. If the server refuses that scope the
sign-in fails; no wider scope is ever asked for in its place. Every
space-separated part of the scope asked must be in the scope granted, at
sign-in and at every refresh: a shorter grant fails the sign-in and ends the
session at a refresh.

```quint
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

### An account is found from its handle, and only one whose data server names a single authorization server is signed in

A typed handle is resolved to the account's identifier first through the
`_atproto` DNS text record of the handle, read over DNS over HTTPS at
`cloudflare-dns.com`, and when that holds no single identifier, through
`https://<handle>/.well-known/atproto-did`. A typed identifier is used as it
is. Only `did:plc` identifiers, read at `plc.directory`, and `did:web`
identifiers naming a bare host, read at that host's `/.well-known/did.json`,
are accepted. The identity document names the account's data server, whose
protected-resource metadata must name exactly one authorization server, and
that server's metadata must name itself as issuer and keep its pushed
request, authorization and token endpoints on its own origin. A handle or
identifier that finds no account is refused as not found, and an account
whose data server or authorization server falls short of these rules is
refused as not supported; both keep the link to Bluesky. The handle shown is
the one in the account's identity document when that handle resolves back to
the same account; otherwise the identifier is shown.

```quint
type Discovery = DiscoveryFound | DiscoveryNotFound | DiscoveryUnsupported
pure def discovery(accountFound: bool, dataServerUsable: bool, serverCount: int, issuerUsable: bool): Discovery =
  if (not(accountFound)) DiscoveryNotFound
  else if (dataServerUsable and serverCount == 1 and issuerUsable) DiscoveryFound
  else DiscoveryUnsupported
pure def shownHandle(handle: str, did: str, confirmed: bool): str = if (confirmed) handle else did
pure def lawAnAccountThatIsNotFoundIsNeverSignedIn(dataServerUsable: bool, serverCount: int, issuerUsable: bool): bool =
  discovery(false, dataServerUsable, serverCount, issuerUsable) == DiscoveryNotFound
pure def lawSeveralAuthorizationServersAreRefused(dataServerUsable: bool, serverCount: int, issuerUsable: bool): bool =
  serverCount != 1 implies discovery(true, dataServerUsable, serverCount, issuerUsable) == DiscoveryUnsupported
pure def lawOnlyUsableServersAreSignedIn(dataServerUsable: bool, issuerUsable: bool): bool =
  (discovery(true, dataServerUsable, 1, issuerUsable) == DiscoveryFound) iff (dataServerUsable and issuerUsable)
pure def lawAnUnconfirmedHandleShowsTheIdentifier(handle: str, did: str): bool = shownHandle(handle, did, false) == did
pure val serverCountValues = Set(0, 1, 2)
```

### A token is kept only for the account the sign-in started for and from the issuer that account's data server still names

The flow stores the identifier, data server and authorization server found
at the start. The callback's `iss` must be that server. The token answer's
`sub` must be that identifier, and after the exchange the identity is
resolved once more: its data server must still name that same authorization
server, or nothing is kept. A reply is written only to the data server the
identity document names. Refreshes go to the token endpoint and issuer
stored on the session.

```quint
pure def tokenAccepted(startedDid: str, subject: str, startedIssuer: str, returnedIssuer: str, namedIssuer: str): bool =
  subject == startedDid and returnedIssuer == startedIssuer and namedIssuer == startedIssuer
pure def lawATokenForAnotherAccountIsRefused(startedDid: str, subject: str, startedIssuer: str): bool =
  subject != startedDid implies not(tokenAccepted(startedDid, subject, startedIssuer, startedIssuer, startedIssuer))
pure def lawAnIssuerTheDataServerNoLongerNamesIsRefused(startedDid: str, startedIssuer: str, namedIssuer: str): bool =
  namedIssuer != startedIssuer implies not(tokenAccepted(startedDid, startedDid, startedIssuer, startedIssuer, namedIssuer))
pure def lawAMatchingAnswerIsKept(startedDid: str, startedIssuer: str): bool =
  tokenAccepted(startedDid, startedDid, startedIssuer, startedIssuer, startedIssuer)
pure val startedDidValues = Set("did:plc:aaaa", "did:web:pds.example")
pure val subjectValues = Set("did:plc:aaaa", "did:plc:bbbb")
pure val startedIssuerValues = Set("https://bsky.social", "https://tngl.sh")
pure val namedIssuerValues = Set("https://bsky.social", "https://tngl.sh", "")
```

### Every address the server calls is https on a public name with a byte limit, a deadline and no redirect

Every address the server reads or writes, from the handle's own host to the
data server, must be `https` on the default port, with no user name or
password, on a host name of at least two labels that is not written as a
number (no IPv4 or IPv6 literal) and is not a local or private name such as
`localhost` or one ending in `.local`, `.internal`, `.localhost` or `.arpa`.
Each call reads at most 256 KiB, waits at most eight seconds and follows no
redirect.

```quint
pure def addressCalled(https: bool, defaultPort: bool, numericHost: bool, localName: bool): bool =
  https and defaultPort and not(numericHost) and not(localName)
pure def lawANumericHostIsNeverCalled(https: bool, defaultPort: bool, localName: bool): bool =
  not(addressCalled(https, defaultPort, true, localName))
pure def lawALocalNameIsNeverCalled(https: bool, defaultPort: bool, numericHost: bool): bool =
  not(addressCalled(https, defaultPort, numericHost, true))
pure def lawPlainHttpIsNeverCalled(defaultPort: bool, numericHost: bool, localName: bool): bool =
  not(addressCalled(false, defaultPort, numericHost, localName))
```

### A session lives at most fourteen days and ends at sign-out or a refused refresh

Signing out deletes the session and clears its cookie. A refresh that
the authorization server refuses, or that grants less than the scope asked, deletes the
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
read; only the winner calls the authorization server. A loser reads the
session again and either finds the fresh token or asks the visitor to try
again.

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
use or direction character is refused, never silently changed. A text that
shows nothing, only white space, joiners, zero-width spaces, invisible
format characters, combining marks, variation selectors and blank fillers
such as the blank Braille pattern and the Hangul fillers, counts as no
graphemes and is refused as empty. Links are not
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
server, its authorization server, the encrypted tokens and timestamps, deleted at sign-out or expiry.
The reply itself lives on Bluesky alone.

```quint
pure val storedAccountFields: List[str] = List("did", "handle", "dataServer", "issuer", "sealedTokens", "createdAt", "expiresAt")
pure def pointsAfterReply(points: int): int = points
pure def lawAReplyLeavesPointsUnchanged(points: int): bool = pointsAfterReply(points) == points
pure def lawNoReplyTextIsStored(stored: str): bool = stored == "text" implies not(storedAccountFields.includes(stored))
pure val storedValues = Set("text", "did", "handle")
```
