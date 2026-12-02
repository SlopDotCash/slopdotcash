# Project social feed

Operator decision, 1 December 2026 (project social feed, step 2): a project's
page shows what the project's Bluesky account posted and what people answered,
with a link to follow the account. The trial is Charter alone, and no owner
setting turns a feed on. `GET /api/v1/project-feed/:id` is a public read with
no session and no write. Slop reads Bluesky's public API
(`public.api.bsky.app`) on the server and keeps a successful answer for five
minutes, so a visitor's browser never calls Bluesky. The conversation stays on
the network: Slop shows it and stores none of it. Posts and replies never
change points, standings or pay.

## Story: Follow a project's public conversation from its page

> As a visitor to a project's page, I want to read what the project posted in
> public and what people answered, and to follow its account, without the page
> depending on Bluesky being reachable.

### Only a project on the feed list has a feed, and the list holds Charter alone

The list names each project's Bluesky account by its permanent identifier
(DID), the handle the follow link shows, and the maintainer's own account.
A project that is not on the list has no feed.

```quint
type FeedAccount = { projectId: str, did: str, handle: str, maintainerDid: str }
pure val charterFeed: FeedAccount =
  { projectId: "charter", did: "did:plc:ebk3b5xh4mm67i7uyrrzg27t", handle: "charter.slop.cash",
    maintainerDid: "did:plc:h5qxrmh3wwje3lcsyqeo5zm6" }
pure val feedAccounts: List[FeedAccount] = List(charterFeed)
pure def feedAccountsOf(projectId: str): List[FeedAccount] =
  feedAccounts.select(account => account.projectId == projectId)
pure def hasFeed(projectId: str): bool = feedAccounts.some(account => account.projectId == projectId)
pure def lawOnlyCharterHasAFeed(projectId: str): bool = hasFeed(projectId) iff projectId == "charter"
pure val projectIdValues = Set("charter", "slopdotcash", "")
```

### A feed serves only a listed project that the public project read serves, and a failed Bluesky read serves nothing

A project off the list, or one the public project read answers as not found
or closed, is not found here too. When Bluesky cannot be read, or its answer
is not the expected shape, the route answers unavailable and keeps nothing; it
never serves an empty feed in place of a failed read.

```quint
type FeedResult = FeedServed | FeedNotFound | FeedUnavailable
pure def feedResult(projectId: str, projectServed: bool, blueskyRead: bool): FeedResult =
  if (not(hasFeed(projectId)) or not(projectServed)) FeedNotFound
  else if (blueskyRead) FeedServed else FeedUnavailable
pure def lawUnlistedProjectIsNotFound(projectId: str, projectServed: bool, blueskyRead: bool): bool =
  not(hasFeed(projectId)) implies feedResult(projectId, projectServed, blueskyRead) == FeedNotFound
pure def lawClosedProjectIsNotFound(projectId: str, blueskyRead: bool): bool =
  feedResult(projectId, false, blueskyRead) == FeedNotFound
pure def lawFailedReadServesNothing(projectId: str, projectServed: bool): bool =
  feedResult(projectId, projectServed, false) != FeedServed
pure def lawListedReadableProjectIsServed(projectServed: bool, blueskyRead: bool): bool =
  (projectServed and blueskyRead) implies feedResult("charter", projectServed, blueskyRead) == FeedServed
```

### A feed holds at most five recent posts with at most ten replies each, kept for five minutes

The posts are the account's own posts and the posts it reposted, newest
first. Replies are the direct replies to the account's own posts; a reposted
post shows none. Replies by the project's account or its maintainer come
first, then the others, oldest first.

```quint
pure val feedPostLimit = 5
pure val feedReplyLimit = 10
pure val feedCacheSeconds = 300
pure def servedCount(found: int, limit: int): int =
  if (found < 0) 0 else if (found > limit) limit else found
pure def lawServedCountIsBounded(found: int, limit: int): bool =
  limit >= 0 implies (0 <= servedCount(found, limit) and servedCount(found, limit) <= limit)
pure def lawServedCountNeverAdds(found: int, limit: int): bool =
  found >= 0 implies servedCount(found, limit) <= found
```

### A stranger's post or reply is served only without a moderation label and with text left after cleaning

Reply text and handles come from strangers. A reply, or a reposted post, is
left out when Bluesky attached any label to it or to its author, or when no
text remains after cleaning. The project's own posts are served whatever
labels its account carries. Cleaning removes control, formatting and
direction characters, collapses white space, limits stacked combining marks
and cuts the text at 600 characters. A handle that is not a plain domain name
is served as "someone". Text is served as plain text; the page never renders
it as markup or as a link.

```quint
pure val feedTextLimit = 600
pure def entryServed(byProject: bool, labelled: bool, blank: bool): bool =
  not(blank) and (byProject or not(labelled))
pure def lawLabelledStrangerIsLeftOut(blank: bool): bool = not(entryServed(false, true, blank))
pure def lawBlankTextIsLeftOut(byProject: bool, labelled: bool): bool = not(entryServed(byProject, labelled, true))
pure def lawOwnPostWithTextIsServed(labelled: bool): bool = entryServed(true, labelled, false)
pure def lawUnlabelledStrangerWithTextIsServed(byProject: bool): bool = entryServed(byProject, false, false)
```
