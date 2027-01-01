# Project social feed

Operator decision, 1 December 2026 (project social feed, step 2): a project's
page shows what the project's Bluesky account posted and what people answered,
with a link to follow the account. No owner setting turns a feed on.
Operator decision, 2 December 2026: the trial is paused and the feed list is
empty. Charter's project feed moved from Bluesky to the public Telegram channel
t.me/SlopCashWanted, so no project page shows a feed; the routes and the page
stay, and a project shows a feed again only by being put back on the list. `GET /api/v1/project-feed/:id` is a public read with
no session and no write. Slop reads Bluesky's public API
(`public.api.bsky.app`) on the server and keeps a successful answer for five
minutes, so a visitor's browser never calls Bluesky. The conversation stays on
the network: Slop shows it and stores none of it. Posts and replies never
change points, standings or pay.

## Story: Follow a project's public conversation from its page

> As a visitor to a project's page, I want to read what the project posted in
> public and what people answered, and to follow its account, without the page
> depending on Bluesky being reachable.

### Only a project on the feed list has a feed, and the list is empty

The list names each project's Bluesky account by its permanent identifier
(DID), the handle the follow link shows, and the maintainer's own account.
A project that is not on the list, or is
[not on Slop](./listing.md#story-show-only-projects-that-pay), has no feed. Since 2 December 2026 the list
is empty, so no project has a feed (operator decision: Charter moved to the
Telegram channel).

```quint
type FeedAccount = { projectId: str, did: str, handle: str, maintainerDid: str }
pure val feedAccounts: List[FeedAccount] = []
pure def feedAccountsOf(projectId: str): List[FeedAccount] =
  feedAccounts.select(account => account.projectId == projectId)
pure def hasFeed(projectId: str): bool = feedAccounts.some(account => account.projectId == projectId)
pure def lawNoProjectHasAFeed(projectId: str): bool = not(hasFeed(projectId))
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
pure def lawListedReadableProjectIsServed(projectId: str, projectServed: bool, blueskyRead: bool): bool =
  (hasFeed(projectId) and projectServed and blueskyRead) implies feedResult(projectId, projectServed, blueskyRead) == FeedServed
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
and cuts the text at 600 characters. Text that shows nothing, only white
space, joiners, combining marks, variation selectors and blank fillers such
as the blank Braille pattern and the Hangul fillers, leaves no text. A handle that is not a plain domain name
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
