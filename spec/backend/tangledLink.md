# Link a Tangled account to a member

Operator decision, 2 December 2026: an outside contributor links their
Tangled account (an atproto account, such as one on `tngl.sh`) to their Slop
member account once, so that pull requests they get merged on Charter's
Tangled copy can be credited to the GitHub account that receives Charter's
pool. Operator decision, 7 December 2026: a link counts on every project
with a Tangled copy that [Charter awards from Tangled
merges](../points/tangledAwards.md) lists, Charter and Slop.

The link reuses the atproto sign-in of
[Reply from a project's page with a Bluesky sign-in](./blueskyReply.md): the
same client metadata, the same way of finding an account from its handle,
the same proof of possession and the same token checks. It asks for identity
only and keeps no token: the only thing kept is the account's verified
identifier, beside the member it belongs to.

## Story: Link a Tangled account to a member

> As a signed-in member who contributes on Tangled, I want to link my Tangled
> account to my Slop account once, so that my merged pull requests on a
> project's Tangled copy can be credited to me.

### Starting and finishing a link is on only when its setting says on and both secrets are present

One deployment setting, `TANGLED_LINK`, turns starting and finishing a link
on. A missing or malformed client signing key or storage key, the same two
secrets the Bluesky sign-in uses, leaves it off. While it is off the start
and the callback answer not found. The public list of links, a member's own
link and unlinking are served whatever the setting, since they need no
sign-in at the account's server.

```quint
type LinkRoute = LinkRouteServed | LinkRouteNotFound
pure def linkOn(linkSetting: str, clientKey: bool, storeKey: bool): bool =
  linkSetting == "on" and clientKey and storeKey
pure def linkRoute(linkSetting: str, clientKey: bool, storeKey: bool): LinkRoute =
  if (linkOn(linkSetting, clientKey, storeKey)) LinkRouteServed else LinkRouteNotFound
pure def lawAMissingSecretTurnsTheLinkOff(linkSetting: str, clientKey: bool, storeKey: bool): bool =
  not(clientKey and storeKey) implies linkRoute(linkSetting, clientKey, storeKey) == LinkRouteNotFound
pure def lawOnlyTheWordOnTurnsTheLinkOn(linkSetting: str, clientKey: bool, storeKey: bool): bool =
  linkSetting != "on" implies linkRoute(linkSetting, clientKey, storeKey) == LinkRouteNotFound
pure val linkSettingValues = Set("on", "off", "")
```

### The client metadata is served while either sign-in is on and names both callbacks

`GET /oauth/bluesky/client-metadata.json` is the client identifier of both
sign-ins. It is served while the Bluesky reply or the Tangled link is on,
and answers not found only while both are off. It names the callback of
each sign-in, and its scope is the Bluesky reply's, of which the link's
scope is a part.

```quint
pure def metadataServed(replyIsOn: bool, linkIsOn: bool): bool = replyIsOn or linkIsOn
pure def lawTheMetadataIsServedWhileEitherIsOn(replyIsOn: bool, linkIsOn: bool): bool =
  metadataServed(replyIsOn, linkIsOn) iff (replyIsOn or linkIsOn)
```

### A link asks for identity only and never a wider scope

The scope asked is exactly `atproto`: the account's identity, with no
permission to write a record, read private data or act for the account. If
the server refuses that scope the link fails; no wider scope is ever asked
for in its place. The scope granted must hold `atproto`, or nothing is kept.

```quint
pure val linkScope = "atproto"
pure def linkScopeAsked(refused: bool): str = if (refused) "" else linkScope
pure def lawScopeIsIdentityOnly(refused: bool): bool =
  linkScopeAsked(refused) == "atproto" or linkScopeAsked(refused) == ""
```

### Only a signed-in member starts a link, and only that member's sign-in finishes it

The start refuses a request with no live member session as not signed in,
and stores the flow with the member's GitHub account and the hash of the
member session that started it. The flow lives ten minutes and only the
browser that started it finishes it, with a capability cookie, as a Bluesky
sign-in flow does. The member session cookie is not sent on the return from
the account's server, so the callback reads the member through the session
the flow names: a callback whose starting session was signed out, has ended
or belongs to a closed account links nothing, and so does one that presents
another member's session.

```quint
type LinkDecision = LinkLinked | LinkTaken | LinkRefused
pure def linkDecision(memberLive: bool, startedBy: str, finishedBy: str, holder: str): LinkDecision =
  if (not(memberLive) or finishedBy != startedBy) LinkRefused
  else if (holder != "" and holder != finishedBy) LinkTaken
  else LinkLinked
pure def linkStartAllowed(memberLive: bool): bool = memberLive
pure def lawLinkNeedsMember(startedBy: str, finishedBy: str, holder: str): bool =
  not(linkStartAllowed(false)) and linkDecision(false, startedBy, finishedBy, holder) == LinkRefused
    and (finishedBy != startedBy implies linkDecision(true, startedBy, finishedBy, holder) == LinkRefused)
pure val startedByValues = Set("101", "202")
pure val finishedByValues = Set("101", "202")
pure val holderValues = Set("", "101", "202")
```

### An account identifier links to at most one member and a member to at most one account

A member holds at most one link: a new link replaces their earlier one. An
account identifier already linked to another member is refused as taken, and
that member's link is left as it was. Linking an identifier again to the
member who holds it keeps the link and records the handle seen.

```quint
pure def didAfterLink(previous: str, did: str, decision: LinkDecision): str =
  if (decision == LinkLinked) did else previous
pure def lawOneToOne(memberLive: bool, startedBy: str, finishedBy: str, holder: str): bool =
  val decided = linkDecision(memberLive, startedBy, finishedBy, holder)
  (decided == LinkLinked implies (holder == "" or holder == finishedBy))
    and ((memberLive and finishedBy == startedBy and holder != "" and holder != finishedBy) implies decided == LinkTaken)
pure def lawANewLinkReplacesTheEarlierOne(previous: str, did: str): bool =
  didAfterLink(previous, did, LinkLinked) == did and didAfterLink(previous, did, LinkTaken) == previous
pure val previousValues = Set("", "did:plc:aaaa", "did:plc:bbbb")
pure val didValues = Set("did:plc:aaaa", "did:plc:bbbb")
```

### Unlinking stops credit for later merges only

A signed-in member may unlink their own account at any time; the row is
deleted and the identifier is free to be linked again, to any member.
Unlinking touches no other member's link, and credit already given for
earlier merges stays.

```quint
pure def holderAfterUnlink(holder: str, unlinking: str): str = if (holder == unlinking) "" else holder
pure def creditAfterUnlink(credited: int): int = credited
pure def lawUnlinkStopsFutureOnly(holder: str, unlinking: str, credited: int): bool =
  holderAfterUnlink(holder, holder) == "" and creditAfterUnlink(credited) == credited
    and (unlinking != holder implies holderAfterUnlink(holder, unlinking) == holder)
pure val unlinkingValues = Set("101", "202")
```

### The list of links is public and holds no token

`GET /api/v1/tangled-links` lists every link, oldest first, to anyone with
no session: the account identifier, the member's numeric GitHub id, node id
and login, and when it was linked. A link is public by design, so anyone can
check whose account a credited identifier is. The stored link holds those
fields and the handle seen at linking; no access or refresh token and no
proof key is ever stored.

```quint
pure val listedLinkFields: List[str] = List("did", "githubId", "githubNodeId", "githubLogin", "linkedAt")
pure val storedLinkFields: List[str] = List("did", "githubId", "githubNodeId", "githubLogin", "handle", "linkedAt")
pure def listServed(memberLive: bool): bool = true
pure def lawListIsPublic(memberLive: bool): bool = listServed(memberLive) and listServed(false)
pure def lawNoTokenIsKept(column: str): bool =
  (column == "accessToken" or column == "refreshToken" or column == "proofKey") implies not(storedLinkFields.includes(column))
pure val columnValues = Set("accessToken", "refreshToken", "proofKey", "did", "handle")
```
