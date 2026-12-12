# Blog

Slop's blog at `/blog` ([blog pages](../frontend/blog.md)): posts written by
Slop's administrators (`ADMIN_GITHUB_IDS`, the same configuration snapshot
that names [project administrators](./projects.md)) with a rich text body, an
optional cover image and an optional video stored in R2. This spec owns one
post: who may write it, when it is readable, how its edits are kept, how its
video is uploaded and attached, and how the administrators hear that it is
live.

A post is stored in the `blog_posts` D1 table: its slug, title, summary,
body, cover and video, status, live time, revision, author and notice state.
Its body is a list of
blocks (paragraph, heading, list, quote, code, image, video and X post), each
with plain text that may carry inline bold, italic, code and HTTPS links, so
the page renders it as text and never as HTML. Every save appends the whole
post to `blog_post_revisions`, which nothing updates or deletes. Media live in
the `BLOG_MEDIA` R2 bucket under a random 128-bit identifier, with a
`blog_media` row naming its kind, content type, size, parts and status.

## Story: Write, publish and edit a post

> As a Slop administrator, I want to draft a post in rich text, publish it,
> and keep editing it after it is live, so that the blog says what Slop is
> doing without a deploy.

### Only an administrator creates, edits, renames, publishes, withdraws or attaches media to a post

Every write is a same-origin JSON request from a signed-in session whose
GitHub id the administrator snapshot names, re-checked on every request. A
member who is not an administrator and a visitor are refused with
`admin_required` and nothing changes. Readers never need an account.

```quint
type BlogActor = Administrator | Member | Visitor
type PostStatus = NoPost | Draft | Published | Withdrawn
type UploadStatus = NoUpload | Uploading | Stored
type MediaKind = VideoMedia | ImageMedia
type NoticeState = NotAnnounced | NoticeClaimed | NoticeSent | NoticeFailed
type Post = {
  status: PostStatus,
  slug: str,
  titled: bool,
  blocks: int,
  revision: int,
  everPublished: bool,
  hasVideo: bool,
  videoParts: int,
  upload: UploadStatus,
  uploadKind: MediaKind,
  declaredParts: int,
  storedParts: int,
  now: int,
  liveAt: int,
  notice: NoticeState
}
pure val maxBlocks = 200
pure val partMebibytes = 8
pure val maxVideoParts = 64
pure val maxImageParts = 1
pure val initial: Post = {
  status: NoPost,
  slug: "",
  titled: false,
  blocks: 0,
  revision: 0,
  everPublished: false,
  hasVideo: false,
  videoParts: 0,
  upload: NoUpload,
  uploadKind: VideoMedia,
  declaredParts: 0,
  storedParts: 0,
  now: 1,
  liveAt: 0,
  notice: NotAnnounced
}
pure def writer(by: BlogActor): bool = by == Administrator
pure def bodyFits(blocks: int): bool = blocks >= 0 and blocks <= maxBlocks
pure def canCreate(p: Post, slug: str, titled: bool, blocks: int, by: BlogActor): bool =
  writer(by) and p.status == NoPost and slug != "" and bodyFits(blocks)
pure def create(p: Post, slug: str, titled: bool, blocks: int, by: BlogActor): Post =
  { ...p, status: Draft, slug: slug, titled: titled, blocks: blocks, revision: 1 }
pure def canEdit(p: Post, titled: bool, blocks: int, by: BlogActor): bool =
  writer(by) and p.status != NoPost and bodyFits(blocks)
    and (p.status == Published implies (titled and blocks > 0))
pure def edit(p: Post, titled: bool, blocks: int, by: BlogActor): Post =
  { ...p, titled: titled, blocks: blocks, revision: p.revision + 1 }
pure def lawOnlyAdministratorsWrite(p: Post, slug: str, titled: bool, blocks: int, parts: int, kind: MediaKind, at: int, by: BlogActor): bool =
  not(writer(by)) implies (
    not(canCreate(p, slug, titled, blocks, by)) and not(canEdit(p, titled, blocks, by))
      and not(canRename(p, slug, by)) and not(canPublish(p, at, by)) and not(canWithdraw(p, by))
      and not(canReserve(p, kind, parts, by)) and not(canStorePart(p, by)) and not(canComplete(p, by))
      and not(canAbandonUpload(p, by))
      and not(canAttachVideo(p, by)) and not(canDetachVideo(p, by))
  )
pure def stepRevisionsOnlyGrow(before: Post, after: Post): bool = after.revision >= before.revision
pure def alwaysAWrittenPostHasARevision(p: Post): bool = (p.status != NoPost) iff (p.revision >= 1)
pure def alwaysNothingPrecedesThePost(p: Post): bool =
  p.status == NoPost implies (not(p.everPublished) and not(p.hasVideo) and p.upload == NoUpload)
```

### A post is published only with a title, a summary and a body, and stays complete while it is live

Publishing needs a non-empty title and summary (`titled`) and at least one
block, and makes the post live now or at the [time it is scheduled
for](#story-schedule-a-post-and-hear-when-it-is-live). An edit to a live post
is public at once, as a new revision, and an edit that would leave a live or
scheduled post without a title, summary or body is refused. Withdrawing takes
a live post down, and a scheduled one out of its schedule.

Every create and save first checks the post's fields and refuses with
`invalid_post` and the first problem it finds: the slug's shape, a title of
at most 160 characters, a summary of at most 300, an author name of 1 to 80,
a cover that names an uploaded image's address, and at most 200 blocks.
Then each block in order: a paragraph or quote of 1 to 6000 characters, a
quote's source of at most 200, a heading of 1 to 160, a list of 1 to 60
items of 1 to 1000, a code block with its code and a language name of at
most 24 lowercase letters, digits, `+`, `#` or `-`, an image with its media
address, alt text of 1 to 300 and a caption of at most 300, a video with its
media address and such a caption, and an X post with its `x.com` or
`twitter.com` status address, an author of 1 to 200 and a text of at most
6000. A text that must be given is not blank once trimmed, and no text holds
a NUL character. The service measures each text (its length in UTF-16 code
units, whether it is blank, whether it holds a NUL) and matches each address
against its pattern; `fieldsVerdict` decides from those facts. A post is
`titled` when neither its title nor its summary is blank.

```quint
type BlogText = { units: int, blank: bool, nul: bool }
type BlockFacts =
  | ParagraphBlock({ text: BlogText })
  | HeadingBlock({ text: BlogText })
  | ListBlock({ items: List[BlogText] })
  | QuoteBlock({ text: BlogText, cite: BlogText })
  | CodeBlock({ text: BlogText, languageShaped: bool })
  | ImageBlock({ mediaShaped: bool, alt: BlogText, caption: BlogText })
  | VideoBlock({ mediaShaped: bool, caption: BlogText })
  | XPostBlock({ urlShaped: bool, author: BlogText, text: BlogText })
type CoverFacts = NoCover | CoverNamed({ shaped: bool })
type FieldFacts = { slugShaped: bool, slug: str, title: BlogText, summary: BlogText, author: BlogText, cover: CoverFacts,
  body: List[BlockFacts] }
type FieldsVerdict = FieldsValid | FieldsInvalid({ problem: str })
pure val maxTitleLength = 160
pure val maxSummaryLength = 300
pure val maxAuthorLength = 80
pure val maxTextLength = 6000
pure val maxListItems = 60
pure val maxItemLength = 1000
pure val maxCiteLength = 200
pure val maxCaptionLength = 300
pure val maxAltLength = 300
pure def within(t: BlogText, limit: int): bool = t.units <= limit and not(t.nul)
pure def filled(t: BlogText, limit: int): bool = not(t.blank) and within(t, limit)
pure def titledText(title: BlogText, summary: BlogText): bool = not(title.blank) and not(summary.blank)
pure def refusedFor(problem: str): FieldsVerdict = FieldsInvalid({ problem: problem })
pure def checked(ok: bool, problem: str): FieldsVerdict = if (ok) FieldsValid else refusedFor(problem)
pure def coverShaped(cover: CoverFacts): bool = match cover { | CoverNamed(c) => c.shaped | NoCover => true }
pure def blockVerdict(block: BlockFacts): FieldsVerdict =
  match block {
    | ParagraphBlock(b) => checked(filled(b.text, maxTextLength), "A paragraph needs 1 to 6000 characters.")
    | HeadingBlock(b) => checked(filled(b.text, maxTitleLength), "A heading needs 1 to 160 characters.")
    | ListBlock(b) => checked(b.items.length() >= 1 and b.items.length() <= maxListItems
        and b.items.every(i => filled(i, maxItemLength)), "A list needs 1 to 60 items of 1 to 1000 characters.")
    | QuoteBlock(b) => checked(filled(b.text, maxTextLength) and within(b.cite, maxCiteLength),
        "A quote needs its text, and a source of at most 200 characters.")
    | CodeBlock(b) => checked(b.text.units >= 1 and within(b.text, maxTextLength) and b.languageShaped,
        "A code block needs its code and a short language name.")
    | ImageBlock(b) => checked(b.mediaShaped and filled(b.alt, maxAltLength) and within(b.caption, maxCaptionLength),
        "An image needs an uploaded image and its alt text.")
    | VideoBlock(b) => checked(b.mediaShaped and within(b.caption, maxCaptionLength), "A video block needs an uploaded video.")
    | XPostBlock(b) => checked(b.urlShaped and filled(b.author, maxCiteLength) and within(b.text, maxTextLength),
        "An X post needs its x.com status address, its author and its text.")
  }
pure def fieldsVerdict(f: FieldFacts): FieldsVerdict =
  if (not(slugAllowed(f.slugShaped, f.slug)))
    refusedFor("The slug must be 3 to 80 lowercase letters, digits and hyphens, and not manage.")
  else if (not(within(f.title, maxTitleLength))) refusedFor("The title must be at most 160 characters.")
  else if (not(within(f.summary, maxSummaryLength))) refusedFor("The summary must be at most 300 characters.")
  else if (not(filled(f.author, maxAuthorLength))) refusedFor("The author name must be 1 to 80 characters.")
  else if (not(coverShaped(f.cover))) refusedFor("The cover must be an uploaded image.")
  else if (f.body.length() > maxBlocks) refusedFor("A post has at most 200 blocks.")
  else f.body.foldl(FieldsValid, (found, block) => if (found == FieldsValid) blockVerdict(block) else found)
pure def publishable(p: Post): bool = p.titled and p.blocks > 0
pure def canPublish(p: Post, at: int, by: BlogActor): bool =
  writer(by) and (p.status == Draft or p.status == Withdrawn or scheduled(p)) and publishable(p) and datable(p, at)
pure def publish(p: Post, at: int, by: BlogActor): Post =
  { ...p, status: Published, everPublished: true, liveAt: liveTime(p, at), revision: p.revision + 1 }
pure def canWithdraw(p: Post, by: BlogActor): bool = writer(by) and p.status == Published
pure def withdraw(p: Post, by: BlogActor): Post =
  { ...p, status: Withdrawn, liveAt: if (scheduled(p)) 0 else p.liveAt, revision: p.revision + 1 }
pure def readable(p: Post): bool = p.status == Published and p.liveAt <= p.now
pure def alwaysAReadablePostIsComplete(p: Post): bool = readable(p) implies publishable(p)
pure def alwaysAPublishedPostIsComplete(p: Post): bool = p.status == Published implies (publishable(p) and p.everPublished)
pure def alwaysAPublishedPostWasPublished(p: Post): bool = readable(p) implies p.everPublished
pure def sometimesPublished(p: Post): bool = readable(p)
pure def sometimesEditedWhileLive(p: Post): bool = readable(p) and p.revision >= 4
pure def sometimesWithdrawn(p: Post): bool = p.status == Withdrawn
pure val eval_witness_sometimesEditedWhileLive = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 0, Administrator),
  ("edit", true, 4, Administrator),
  ("edit", true, 5, Administrator)
)
```

### A post's address never changes once it has been published

A draft's slug may be renamed to another lowercase slug of 3 to 80 letters,
digits and hyphens that no other post holds and that is not `manage`. Once a
post has been published or scheduled, its slug is fixed for ever, so a shared
link and its card keep working even after the post is withdrawn and published
again.

```quint
pure def slugAllowed(shaped: bool, slug: str): bool = shaped and slug != "manage"
pure def canRename(p: Post, slug: str, by: BlogActor): bool =
  writer(by) and p.status == Draft and not(p.everPublished) and slug != "" and slug != p.slug
pure def rename(p: Post, slug: str, by: BlogActor): Post = { ...p, slug: slug, revision: p.revision + 1 }
pure def stepPublishedSlugIsFixed(before: Post, after: Post): bool =
  before.everPublished implies after.slug == before.slug
pure def sometimesRenamedDraft(p: Post): bool = p.status == Draft and p.slug == "agents-explained"
pure val eval_witness_sometimesRenamedDraft = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("rename", "agents-explained", Administrator)
)
```

## Story: Schedule a post and hear when it is live

> As a Slop administrator, I want to date a post in the future and get an
> email when it is public, so that posts appear days apart without anyone
> publishing them on the day.

### A scheduled post is public only from its live time, and a post keeps the time it first went live

Publishing takes an optional publish date. With none, or one already past,
the post is live now. With a later one, at most 731 days ahead, it is
scheduled: stored as published with that live time, and answered to its
administrators as scheduled. A date that is not an exact instant, or that is
further ahead, is refused with `invalid_publish_date`. Publishing a scheduled
post again moves its date, or makes it live now. Nothing publishes it when
the date comes: every public read asks for a published post whose live time
is not after the server's clock, so until then the list, the post's address,
its player, its oEmbed answer, its served head, the sitemap and the feed (its
newest 50 live posts) all answer as if it did not exist.

Once a post has been live, its live time never changes: publishing it again
after a withdrawal makes it live at once under its first date, and a later
date is refused. Withdrawing a scheduled post clears its date, so it was
never live and may be scheduled again. Publishing a live post is refused,
saying it is already live, and a date moved while the post goes live and is
[announced](#the-administrators-are-emailed-once-when-a-post-is-first-live-and-never-again)
is refused as a stale revision, so an announced post is never hidden again
by its date.

```quint
pure val maxScheduleAhead = 63158400000
pure val maxFeedPosts = 50
pure def scheduled(p: Post): bool = p.status == Published and p.liveAt > p.now
pure def wasLive(p: Post): bool = p.liveAt > 0 and p.liveAt <= p.now
pure def datable(p: Post, at: int): bool = at <= p.now + maxScheduleAhead and (wasLive(p) implies at <= p.now)
pure def liveTime(p: Post, at: int): int = if (wasLive(p)) p.liveAt else if (at > p.now) at else p.now
pure def canWait(p: Post, at: int): bool = at > p.now
pure def wait(p: Post, at: int): Post = { ...p, now: at }
pure def alwaysAScheduledPostIsNotReadable(p: Post): bool = scheduled(p) implies (not(readable(p)) and not(wasLive(p)))
pure def alwaysAPublishedPostHasALiveTime(p: Post): bool =
  p.now >= 1 and p.liveAt >= 0 and (p.status == Published implies p.liveAt >= 1)
pure def alwaysOnlyAScheduleLiesAhead(p: Post): bool =
  (p.liveAt > p.now implies p.status == Published) and (p.liveAt > 0 implies p.everPublished)
pure def stepTimeOnlyMovesForward(before: Post, after: Post): bool = after.now >= before.now
pure def stepTheFirstLiveTimeIsKept(before: Post, after: Post): bool =
  wasLive(before) implies after.liveAt == before.liveAt
pure def stepAScheduledPostGoesLiveByTimeOrPublishing(before: Post, via: str, after: Post): bool =
  (scheduled(before) and readable(after)) implies (via == "wait" or via == "publish")
pure def sometimesScheduled(p: Post): bool = scheduled(p)
pure def sometimesRescheduled(p: Post): bool = scheduled(p) and p.revision == 3 and p.liveAt == 100
pure def sometimesLiveOnSchedule(p: Post): bool = readable(p) and p.liveAt == 50 and p.now == 100
pure def sometimesWithdrawnBeforeLive(p: Post): bool = p.status == Withdrawn and p.liveAt == 0 and p.everPublished
pure val atValues = Set(0, 1, 50, 100, 1000, 63158400001, 63158400002)
pure val eval_witness_sometimesScheduled = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 50, Administrator)
)
pure val eval_witness_sometimesRescheduled = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 50, Administrator),
  ("publish", 100, Administrator)
)
pure val eval_witness_sometimesLiveOnSchedule = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 50, Administrator),
  ("wait", 100, Visitor)
)
pure val eval_witness_sometimesWithdrawnBeforeLive = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 50, Administrator),
  ("withdraw", Administrator)
)
```

### The administrators are emailed once, when a post is first live, and never again

The notification service's five-minute run looks for live posts that have not
been announced, oldest first and at most 10 a run, and emails each address of
its administrator recipients (`ADMIN_EMAILS`): the subject "New Slop blog
post: <title>" without header controls, and a text with the title, the
summary, the post's address `https://slop.cash/blog/<slug>`, the time it went
live, and its editor `https://slop.cash/blog/manage/<id>`, both on the
deployment's own site (`https://staging.slop.cash` from staging). A post published
now and one that reached its date are announced the same way. The service
reads its deployment from `SLOP_ENVIRONMENT` (production when unset), and the
same deployment checks the review address of the project application notice
it emails the same administrators: from staging only an
`https://staging.slop.cash/admin` address is accepted and one on
`https://slop.cash` is refused, so a staging email never links to
production.

The claim is durable before the send, so overlapping runs cannot send twice.
The post is then recorded as sent with the number of addresses the mail
service accepted, or as failed when any address was refused or its answer is
unknown. Either way, and after a claim whose outcome was never recorded,
nothing sends it again, whether the post is edited, withdrawn or published
again ([the same rule as spending notices](../slopbot/spendAlerts.md)). A run
whose sender or recipients are misconfigured claims nothing. A blog email
that fails does not stop the run's
[inbox mail](../operations/notifications.md), nor the other way round. Only
the administrators' own answers say whether a post was announced.

```quint
pure val maxNoticesPerRun = 10
pure def canClaimNotice(p: Post, configured: bool): bool = configured and readable(p) and p.notice == NotAnnounced
pure def claimNotice(p: Post, configured: bool): Post = { ...p, notice: NoticeClaimed }
pure def canSettleNotice(p: Post, sent: bool): bool = p.notice == NoticeClaimed
pure def settleNotice(p: Post, sent: bool): Post = { ...p, notice: if (sent) NoticeSent else NoticeFailed }
pure def alwaysAnAnnouncedPostWasLive(p: Post): bool = p.notice != NotAnnounced implies wasLive(p)
pure def stepANoticeNeverGoesBack(before: Post, after: Post): bool =
  (before.notice != NotAnnounced implies after.notice != NotAnnounced)
    and ((before.notice == NoticeSent or before.notice == NoticeFailed) implies after.notice == before.notice)
pure def stepANoticeIsClaimedBeforeItIsSent(before: Post, after: Post): bool =
  (before.notice == NotAnnounced implies (after.notice == NotAnnounced or after.notice == NoticeClaimed))
    and (after.notice != before.notice implies after.revision == before.revision)
pure def sometimesAnnounced(p: Post): bool = readable(p) and p.notice == NoticeSent
pure def sometimesAnnouncedOnSchedule(p: Post): bool = p.notice == NoticeSent and p.liveAt == 50 and p.now == 100
pure def sometimesNoticeFailed(p: Post): bool = p.notice == NoticeFailed
pure def sometimesRepublishedOnceAnnounced(p: Post): bool = readable(p) and p.notice == NoticeSent and p.revision == 4
pure val eval_witness_sometimesAnnounced = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 0, Administrator),
  ("claimNotice", true, Visitor),
  ("settleNotice", true, Visitor)
)
pure val eval_witness_sometimesAnnouncedOnSchedule = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 50, Administrator),
  ("wait", 100, Visitor),
  ("claimNotice", true, Visitor),
  ("settleNotice", true, Visitor)
)
pure val eval_witness_sometimesNoticeFailed = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 0, Administrator),
  ("claimNotice", true, Visitor),
  ("settleNotice", false, Visitor)
)
pure val eval_witness_sometimesRepublishedOnceAnnounced = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", 0, Administrator),
  ("claimNotice", true, Visitor),
  ("settleNotice", true, Visitor),
  ("withdraw", Administrator),
  ("publish", 0, Administrator)
)
```

## Story: Upload a video or image to R2 and attach it

> As a Slop administrator, I want to upload an explainer video or a
> screenshot for a post, so that the post and its share card can show it.

### An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part

The administrator reserves an upload with its kind, its content type
(`video/mp4` or `video/webm` for a video, `image/png`, `image/jpeg` or
`image/webp` for an image) and its byte size. The backend opens an R2
multipart upload, records the media row as uploading with the number of
8 MiB parts the size needs (at most 64 for a video, so 512 MiB, and 1 for an
image, so 8 MiB), and answers with a one-time upload address carrying a
random capability whose SHA-256 alone is stored. Each part is a `PUT` of raw
bytes to that address with its part number; a part of the wrong size, a
number out of range or an address that names no uploading media is refused.
Completing needs every part, closes the R2 upload, and drops the capability.
One upload is open per post at a time: reserving a new one first abandons
the open one, whose capability stops working. A stored medium is served at
`/api/v1/blog/media/<id>` with byte ranges to anyone who has its address,
which only a post or its editor reveals.

A size needs as many parts as it has whole or started 8 MiB pieces
(`partCountOf`); every part but the last is exactly 8 MiB, and the last holds
the rest (`expectedPartBytes`), so the parts add up to the size. A `Range`
header `bytes=<first>-<last>`, `bytes=<first>-` or `bytes=-<suffix>` is
answered 206 with at most 8 MiB from its first byte, and a last byte beyond
the medium's end, or a suffix longer than the medium, stops at its end. A
first byte at or after the end, a last byte before the first, or an empty
suffix is answered 416. Any other header, or none, serves the whole medium.
The service reads the header's digits; `byteRange` decides.

```quint
type RangeBound = Unbounded | At({ at: int })
type ByteRange = WholeMedium | Unsatisfiable | Bytes({ offset: int, length: int })
pure val partBytes = partMebibytes * 1048576
pure val maxRangeBytes = 8388608
pure def partCountOf(sizeBytes: int): int = sizeBytes / partBytes + (if (sizeBytes % partBytes > 0) 1 else 0)
pure def expectedPartBytes(sizeBytes: int, partNumber: int): int =
  if (partNumber < partCountOf(sizeBytes)) partBytes else sizeBytes - partBytes * (partCountOf(sizeBytes) - 1)
pure def lawPartsAddUpToTheSize(sizeBytes: int, partNumber: int): bool =
  (sizeBytes >= 1 and partNumber >= 1 and partNumber <= partCountOf(sizeBytes)) implies (
    expectedPartBytes(sizeBytes, partNumber) >= 1 and expectedPartBytes(sizeBytes, partNumber) <= partBytes
      and partBytes * (partCountOf(sizeBytes) - 1) + expectedPartBytes(sizeBytes, partCountOf(sizeBytes)) == sizeBytes
  )
pure def smaller(a: int, b: int): int = if (a < b) a else b
pure def suffixRange(suffix: int, total: int): ByteRange =
  if (suffix <= 0) Unsatisfiable else Bytes({ offset: total - suffix, length: smaller(suffix, maxRangeBytes) })
pure def spanRange(start: int, end: int): ByteRange =
  if (end < start) Unsatisfiable else Bytes({ offset: start, length: smaller(end - start + 1, maxRangeBytes) })
pure def lastByteOf(toByte: RangeBound, total: int): int = match toByte { | At(l) => smaller(l.at, total - 1) | Unbounded => total - 1 }
pure def suffixOf(toByte: RangeBound, total: int): ByteRange =
  match toByte { | At(l) => suffixRange(smaller(l.at, total), total) | Unbounded => WholeMedium }
pure def byteRange(fromByte: RangeBound, toByte: RangeBound, total: int): ByteRange =
  match fromByte {
    | At(f) => if (f.at >= total) Unsatisfiable else spanRange(f.at, lastByteOf(toByte, total))
    | Unbounded => suffixOf(toByte, total)
  }
pure def readBound(bound: RangeBound): bool = match bound { | At(b) => b.at >= 0 | Unbounded => true }
pure def lawARangeStaysInsideTheMedium(fromByte: RangeBound, toByte: RangeBound, total: int): bool =
  val served = byteRange(fromByte, toByte, total)
  (total >= 1 and readBound(fromByte) and readBound(toByte)) implies (
    match served {
      | Bytes(r) => r.offset >= 0 and r.length >= 1 and r.length <= maxRangeBytes and r.offset + r.length <= total
      | _ => true
    }
  )
pure val sizeBytesValues = Set(1, 8388607, 8388608, 8388609, 536870912)
pure val partNumberValues = Set(0, 1, 2, 63, 64, 65)
pure val fromByteValues = Set(Unbounded, At({ at: 0 }), At({ at: 5 }), At({ at: 99 }), At({ at: 100 }), At({ at: 9000000 }))
pure val toByteValues = Set(Unbounded, At({ at: 0 }), At({ at: 4 }), At({ at: 99 }), At({ at: 100 }), At({ at: 9000000 }))
pure val totalValues = Set(1, 100, 16777216)
pure def partsFor(kind: MediaKind): int = if (kind == VideoMedia) maxVideoParts else maxImageParts
pure def canReserve(p: Post, kind: MediaKind, parts: int, by: BlogActor): bool =
  writer(by) and p.status != NoPost and p.upload != Uploading and parts >= 1 and parts <= partsFor(kind)
pure def reserve(p: Post, kind: MediaKind, parts: int, by: BlogActor): Post =
  { ...p, upload: Uploading, uploadKind: kind, declaredParts: parts, storedParts: 0 }
pure def canStorePart(p: Post, by: BlogActor): bool =
  writer(by) and p.upload == Uploading and p.storedParts < p.declaredParts
pure def storePart(p: Post, by: BlogActor): Post = { ...p, storedParts: p.storedParts + 1 }
pure def canComplete(p: Post, by: BlogActor): bool =
  writer(by) and p.upload == Uploading and p.storedParts == p.declaredParts
pure def complete(p: Post, by: BlogActor): Post = { ...p, upload: Stored }
pure def canAbandonUpload(p: Post, by: BlogActor): bool = writer(by) and p.upload == Uploading
pure def abandonUpload(p: Post, by: BlogActor): Post = { ...p, upload: NoUpload, declaredParts: 0, storedParts: 0 }
pure def alwaysPartsStayWithinTheReservation(p: Post): bool =
  p.storedParts >= 0 and p.storedParts <= p.declaredParts and p.declaredParts <= partsFor(p.uploadKind)
pure def alwaysAnUploadHasParts(p: Post): bool = p.upload != NoUpload implies p.declaredParts >= 1
pure def alwaysAStoredUploadHasEveryPart(p: Post): bool =
  p.upload == Stored implies (p.declaredParts >= 1 and p.storedParts == p.declaredParts)
pure def sometimesUploading(p: Post): bool = p.upload == Uploading and p.storedParts >= 1
pure def sometimesAbandonedAndReservedAgain(p: Post): bool = p.upload == Uploading and p.uploadKind == ImageMedia and p.declaredParts == 1 and p.revision == 1
pure val eval_witness_sometimesAbandonedAndReservedAgain = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("reserve", VideoMedia, 2, Administrator),
  ("abandonUpload", Administrator),
  ("reserve", ImageMedia, 1, Administrator)
)
```

### A post shows a video only once its upload is stored, and a new video replaces it only after the old one is detached

Attaching names the stored video on the post as a new revision; detaching
clears it. The upload slot is free again once a video is attached, so the
next screenshot can be uploaded while the video stays on the post. A post never names a video that is still uploading or an image as
its video, so its page, its share card and its oEmbed answer always point at
bytes R2 holds. Images are placed in the body and the cover by their media
address once stored.

```quint
pure def canAttachVideo(p: Post, by: BlogActor): bool =
  writer(by) and p.upload == Stored and p.uploadKind == VideoMedia and not(p.hasVideo)
pure def attachVideo(p: Post, by: BlogActor): Post =
  { ...p, hasVideo: true, videoParts: p.declaredParts, upload: NoUpload, declaredParts: 0, storedParts: 0,
    revision: p.revision + 1 }
pure def canDetachVideo(p: Post, by: BlogActor): bool = writer(by) and p.hasVideo
pure def detachVideo(p: Post, by: BlogActor): Post = { ...p, hasVideo: false, videoParts: 0, revision: p.revision + 1 }
pure def alwaysAVideoIsStored(p: Post): bool =
  (p.hasVideo iff p.videoParts >= 1) and p.videoParts <= maxVideoParts
pure def stepAVideoIsAttachedOnlyFromAStoredVideoUpload(before: Post, via: str, after: Post): bool =
  via == "attachVideo" implies (before.upload == Stored and before.uploadKind == VideoMedia)
pure def sometimesPublishedWithVideo(p: Post): bool = readable(p) and p.hasVideo
pure val eval_witness_sometimesPublishedWithVideo = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("reserve", VideoMedia, 2, Administrator),
  ("storePart", Administrator),
  ("storePart", Administrator),
  ("complete", Administrator),
  ("attachVideo", Administrator),
  ("publish", 0, Administrator)
)
pure val slugValues = Set("", "how-slop-works", "agents-explained")
pure val titledValues = Set(true, false)
pure val blocksValues = Set(0, 1, 3, 200, 201)
pure val partsValues = Set(0, 1, 2, 64, 65)
pure val kindValues = Set(VideoMedia, ImageMedia)
pure val byValues = Set(Administrator, Member, Visitor)
```

## Story: Share a post on X and embed it elsewhere

> As a reader, I want to share a post on X so that a video post plays its
> video in the post, and a site that embeds Slop links can show the post.

### A video post shares its video, and any other post shares its title

"Share on X" opens `https://x.com/intent/post` with `url` set to the post's
canonical address `https://slop.cash/blog/<slug>`. A post without a video
adds `text` set to its title; a post with a video sends the address alone, so
the post on X is the video, played by the address's card instead of text.

The served head of a live post names its title ("<title> · Slop"),
summary, canonical address and an `application/json+oembed` discovery link,
and marks the page as an article (`og:type` `article`) with the times it went
live and was last changed. It carries one JSON-LD `BlogPosting` with the
post's headline, description, author, publisher, dates, image, canonical page
and body text, and its video as a `VideoObject`; its `<` is escaped, so no
post can close the script.
The head is read for every request, so a post's address is never answered as
unchanged (304) and carries no validator of the site's shell: an edit, a
withdrawal or a post going live shows at the next request. An address that
names no live post is served with the title "Blog · Slop", `noindex` and no
canonical, and when the posts cannot be read the shell keeps its usual head.
A video post's card is X's player card (`twitter:card` `player`, with
`twitter:player` its player page
`https://slop.cash/api/v1/blog/posts/<slug>/player` at 1280×720,
`twitter:player:stream` its video and `og:video` the same), and its image is
its cover or the Slop share image; a post with a cover and no video is a large
image card of the cover, and any other post is a large image card of the Slop
share image. The player page is a bare HTML page holding only the video, which
any site may frame.

```quint
type ShareCard = PlayerCard | CoverCard | SiteImageCard
type EmbedKind = VideoEmbed | LinkEmbed
pure def shareCardOf(hasVideo: bool, hasCover: bool): ShareCard =
  if (hasVideo) PlayerCard else if (hasCover) CoverCard else SiteImageCard
pure def shareCarriesText(hasVideo: bool): bool = not(hasVideo)
pure def embedKindOf(hasVideo: bool): EmbedKind = if (hasVideo) VideoEmbed else LinkEmbed
pure def lawAVideoPostSharesItsVideo(hasVideo: bool, hasCover: bool): bool =
  hasVideo implies (shareCardOf(hasVideo, hasCover) == PlayerCard and not(shareCarriesText(hasVideo))
    and embedKindOf(hasVideo) == VideoEmbed)
pure def lawAPostWithoutVideoSharesItsTitle(hasVideo: bool, hasCover: bool): bool =
  not(hasVideo) implies (shareCarriesText(hasVideo) and shareCardOf(hasVideo, hasCover) != PlayerCard
    and embedKindOf(hasVideo) == LinkEmbed)
pure val hasVideoValues = Set(true, false)
pure val hasCoverValues = Set(true, false)
```

### oEmbed answers a published post's address with a player no larger than the consumer asked for

`GET /api/v1/oembed?url=<post address>&format=json` answers oEmbed 1.0 for a
live post on `slop.cash` (with or without `www.`): `type` `video` with
an `iframe` of its player page for a video post, else `type` `link`, with its
title, author, provider "Slop" at `https://slop.cash`, and its cover or the
Slop share image as the thumbnail. `format=xml` is answered 501, and an
address that is not a live post 404. The player is 1280×720 at most,
16:9, and no wider than `maxwidth` and no taller than `maxheight` when either
is given; a limit that leaves it narrower than 200 is answered 404, as the
oEmbed specification asks of a size the provider cannot meet.

```quint
pure val playerWidth = 1280
pure val minEmbedWidth = 200
pure def limitedTo(limit: int, value: int): int = if (limit > 0 and limit < value) limit else value
pure def embedWidth(maxwidth: int, maxheight: int): int = limitedTo(maxwidth, limitedTo(maxheight * 16 / 9, playerWidth))
pure def embedHeight(maxwidth: int, maxheight: int): int = embedWidth(maxwidth, maxheight) * 9 / 16
pure def embedFits(maxwidth: int, maxheight: int): bool = embedWidth(maxwidth, maxheight) >= minEmbedWidth
pure def lawAnEmbedFitsWhatWasAsked(maxwidth: int, maxheight: int): bool =
  embedFits(maxwidth, maxheight) implies (
    embedWidth(maxwidth, maxheight) <= playerWidth
      and (maxwidth > 0 implies embedWidth(maxwidth, maxheight) <= maxwidth)
      and (maxheight > 0 implies embedHeight(maxwidth, maxheight) <= maxheight)
      and embedHeight(maxwidth, maxheight) * 16 <= embedWidth(maxwidth, maxheight) * 9
  )
pure val maxwidthValues = Set(0, 100, 199, 200, 640, 1280, 4000)
pure val maxheightValues = Set(0, 100, 360, 720, 2000)
```
