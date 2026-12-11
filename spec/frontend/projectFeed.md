# Project page feed

Operator decision, 1 December 2026 (project social feed, step 2): the page of
a project on the [feed list](../backend/projectFeed.md) shows its recent
Bluesky posts and the replies to them, with a link to follow the account.
The page reads `GET /api/v1/project-feed/:id` from Slop and never calls
Bluesky. Every other project's page is unchanged and makes no feed request.
Operator decision, 2 December 2026: the feed list is empty, so no project's
page shows the section or asks for a feed or a Bluesky session; Charter's
page moved its feed to the Telegram channel t.me/SlopCashWanted.

## Story: See a project's public conversation on its page

> As a visitor to a listed project's page, I want its latest posts and what people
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
pure def lawListedReadyFeedShows(projectId: str, posts: int): bool =
  (PF::hasFeed(projectId) and posts > 0) implies feedSectionShown(projectId, FeedReady, posts)
pure val projectIdValues = Set("charter", "slopdotcash", "")
```

## Story: Reply to a project's post without leaving its page

> As a visitor to a listed project's page with a Bluesky account, I want to sign in
> with Bluesky and reply under a post right there, keeping what I typed
> through the sign-in, and the page as it was whenever replying here is off.

Operator decision, 2 December 2026 (project social feed, step 2b): the page
half of [replying from a project's page](../backend/blueskyReply.md). The
conversation section reads `GET /api/v1/bluesky/session` once when it shows.
Every post card keeps its "Reply on Bluesky" link whatever the visitor's
state.

### Sign-in is offered only while replying is on and the visitor is signed out, and an off feature leaves the section as before

A session read answering 401 means signed out; one answering anything else
than an account or 401, the not found of a switched-off feature included,
means off, and the section shows exactly what it showed before this story:
no sign-in button, no reply form and no signed-in line. Signed out, the
section has one handle field, "Your handle, to reply here", above the posts,
and each card offers "Sign in with Bluesky to reply here" beside its link.
The sign-in starts with the handle typed there, which may belong to Bluesky
or to another atproto server. With no handle typed the card asks for one
first; a handle that finds no account and an account whose server is not
supported each get their own plain message, and the card keeps its "Reply on
Bluesky" link. Signed in, each
card has a reply form and the section names the account once, with a way to
sign out. A reply refused because the sign-in ended, or a sign-out, makes
the visitor signed out on the page.

```quint
type BlueskyVisitor = VisitorOff | VisitorSignedOut | VisitorSignedIn
pure def signInOffered(visitor: BlueskyVisitor): bool = visitor == VisitorSignedOut
pure def replyFormShown(visitor: BlueskyVisitor): bool = visitor == VisitorSignedIn
pure def lawAnOffFeatureAddsNothing(visitor: BlueskyVisitor): bool =
  visitor == VisitorOff implies (not(signInOffered(visitor)) and not(replyFormShown(visitor)))
pure def lawSignInAndFormNeverShowTogether(visitor: BlueskyVisitor): bool =
  not(signInOffered(visitor) and replyFormShown(visitor))
pure def lawASignedOutVisitorIsOfferedSignIn(visitor: BlueskyVisitor): bool =
  signInOffered(visitor) iff visitor == VisitorSignedOut
```

### A reply can be sent only with one to three hundred graphemes and at most three thousand bytes, and not while one is sending

The page counts the text as the server will see it, line endings as line
feeds, tabs as spaces and the ends trimmed, and a text that shows nothing
as no graphemes, and shows the count against 300.
The send button is off while the text is empty or too long and while a reply
from that card is on its way. A posted reply shows at once under its post,
marked as just posted, with a note that it appears for everyone within a few
minutes, and the text box empties.

```quint
import blueskyReply as BR from "../backend/blueskyReply"
pure def replySendable(graphemes: int, bytes: int, sending: bool): bool =
  BR::replyTextAccepted(graphemes, bytes, false) and not(sending)
pure def lawNothingIsSentWhileSending(graphemes: int, bytes: int): bool = not(replySendable(graphemes, bytes, true))
pure def lawAnEmptyOrOverlongReplyIsNotSendable(graphemes: int, bytes: int, sending: bool): bool =
  (graphemes < 1 or graphemes > BR::replyGraphemeLimit or bytes > BR::replyByteLimit) implies not(replySendable(graphemes, bytes, sending))
pure def lawAReplyWithinTheLimitsIsSendable(graphemes: int, bytes: int): bool =
  (graphemes >= 1 and graphemes <= BR::replyGraphemeLimit and bytes <= BR::replyByteLimit) implies replySendable(graphemes, bytes, false)
pure val graphemesValues = Set(0, 1, 300, 301)
pure val bytesValues = Set(0, 1, 3000, 3001)
```

### A draft is kept through the sign-in, restored once after a connected return and then cleared

Before the page leaves for Bluesky it keeps the card's text in session
storage. The return carries `?bluesky=connected`, `cancelled`, `unsupported`
or `failed`; the page removes that parameter from the address at once, so a
reload does not repeat it, and says plainly what happened unless it
connected. Any return clears the kept draft, and only a connected one puts it
back in its card's text box.

```quint
type BlueskyReturn = NoReturn | ReturnConnected | ReturnCancelled | ReturnUnsupported | ReturnFailed
pure def draftRestored(back: BlueskyReturn, kept: bool): bool = back == ReturnConnected and kept
pure def draftKeptAfter(back: BlueskyReturn): bool = back == NoReturn
pure def returnNoticeShown(back: BlueskyReturn): bool = back != NoReturn and back != ReturnConnected
pure def lawOnlyAConnectedReturnRestoresADraft(back: BlueskyReturn, kept: bool): bool =
  draftRestored(back, kept) implies back == ReturnConnected
pure def lawAReturnClearsTheDraft(back: BlueskyReturn): bool =
  back != NoReturn implies not(draftKeptAfter(back))
pure def lawADraftIsRestoredOnce(kept: bool): bool =
  draftRestored(ReturnConnected, kept) implies not(draftRestored(NoReturn, draftKeptAfter(ReturnConnected)))
```
