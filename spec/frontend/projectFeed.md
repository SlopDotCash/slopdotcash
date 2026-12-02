# Project page feed

Operator decision, 1 December 2026 (project social feed, step 2): the page of
a project on the [feed list](../backend/projectFeed.md) shows its recent
Bluesky posts and the replies to them, with a link to follow the account.
The page reads `GET /api/v1/project-feed/:id` from Slop and never calls
Bluesky. Every other project's page is unchanged and makes no feed request.

## Story: See a project's public conversation on its page

> As a visitor to Charter's page, I want its latest posts and what people
> answered, with a way to follow, and the page as it was whenever the feed
> cannot be read.

### The feed section shows only for a listed project whose read succeeded with a post, and a project off the list is never asked for

While the read is loading, and when it fails or returns no posts, the page
shows nothing in the section's place: no heading, no message and no retry. A
post's replies block shows only when the post has a reply. The section links
to the account's profile on Bluesky and each post to itself there. Each post
is a card that names the account, says how many replies are shown and links
to the post to reply on Bluesky. Post and reply text renders as plain text.

```quint
import projectFeed as PF from "../backend/projectFeed"
type FeedStatus = FeedLoading | FeedReady | FeedFailed
pure def feedRequested(projectId: str): bool = PF::hasFeed(projectId)
pure def feedSectionShown(projectId: str, status: FeedStatus, posts: int): bool =
  PF::hasFeed(projectId) and status == FeedReady and posts > 0
pure def repliesShown(replies: int): bool = replies > 0
pure def lawUnlistedProjectIsNeverAsked(projectId: str, status: FeedStatus, posts: int): bool =
  not(PF::hasFeed(projectId)) implies (not(feedRequested(projectId)) and not(feedSectionShown(projectId, status, posts)))
pure def lawFailedOrLoadingReadShowsNothing(projectId: str, status: FeedStatus, posts: int): bool =
  status != FeedReady implies not(feedSectionShown(projectId, status, posts))
pure def lawEmptyFeedShowsNothing(projectId: str, status: FeedStatus): bool =
  not(feedSectionShown(projectId, status, 0))
pure def lawListedReadyFeedShows(posts: int): bool =
  posts > 0 implies feedSectionShown("charter", FeedReady, posts)
pure val projectIdValues = Set("charter", "slopdotcash", "")
```
