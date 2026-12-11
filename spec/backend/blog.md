# Blog

Slop's blog at `/blog` ([blog pages](../frontend/blog.md)): posts written by
Slop's administrators (`ADMIN_GITHUB_IDS`, the same configuration snapshot
that names [project administrators](./projects.md)) with a rich text body, an
optional cover image and an optional video stored in R2. This spec owns one
post: who may write it, when it is readable, how its edits are kept, and how
its video is uploaded and attached.

A post is stored in the `blog_posts` D1 table: its slug, title, summary,
body, cover and video, status, revision and author. Its body is a list of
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
  storedParts: int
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
  storedParts: 0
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
pure def lawOnlyAdministratorsWrite(p: Post, slug: str, titled: bool, blocks: int, parts: int, kind: MediaKind, by: BlogActor): bool =
  not(writer(by)) implies (
    not(canCreate(p, slug, titled, blocks, by)) and not(canEdit(p, titled, blocks, by))
      and not(canRename(p, slug, by)) and not(canPublish(p, by)) and not(canWithdraw(p, by))
      and not(canReserve(p, kind, parts, by)) and not(canStorePart(p, by)) and not(canComplete(p, by))
      and not(canAbandonUpload(p, by))
      and not(canAttachVideo(p, by)) and not(canDetachVideo(p, by))
  )
pure def stepRevisionsOnlyGrow(before: Post, after: Post): bool = after.revision >= before.revision
pure def alwaysAWrittenPostHasARevision(p: Post): bool = (p.status != NoPost) iff (p.revision >= 1)
```

### A post is published only with a title, a summary and a body, and stays complete while it is live

Publishing needs a non-empty title and summary (`titled`) and at least one
block. An edit to a published post goes live at once, as a new revision, and
is refused if it would leave the post without a title, summary or body.

```quint
pure def publishable(p: Post): bool = p.titled and p.blocks > 0
pure def canPublish(p: Post, by: BlogActor): bool =
  writer(by) and (p.status == Draft or p.status == Withdrawn) and publishable(p)
pure def publish(p: Post, by: BlogActor): Post =
  { ...p, status: Published, everPublished: true, revision: p.revision + 1 }
pure def canWithdraw(p: Post, by: BlogActor): bool = writer(by) and p.status == Published
pure def withdraw(p: Post, by: BlogActor): Post = { ...p, status: Withdrawn, revision: p.revision + 1 }
pure def readable(p: Post): bool = p.status == Published
pure def alwaysAReadablePostIsComplete(p: Post): bool = readable(p) implies publishable(p)
pure def alwaysAPublishedPostWasPublished(p: Post): bool = readable(p) implies p.everPublished
pure def sometimesPublished(p: Post): bool = readable(p)
pure def sometimesEditedWhileLive(p: Post): bool = readable(p) and p.revision >= 4
pure def sometimesWithdrawn(p: Post): bool = p.status == Withdrawn
pure val eval_witness_sometimesEditedWhileLive = (
  ("create", "how-slop-works", true, 3, Administrator),
  ("publish", Administrator),
  ("edit", true, 4, Administrator),
  ("edit", true, 5, Administrator)
)
```

### A post's address never changes once it has been published

A draft's slug may be renamed to another lowercase slug of 3 to 80 letters,
digits and hyphens that no other post holds and that is not `manage`. Once a
post has been published, its slug is fixed for ever, so a shared link and its
card keep working even after the post is withdrawn and published again.

```quint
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

```quint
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
  ("publish", Administrator)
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

The served head of a published post names its title ("<title> · Slop"),
summary, canonical address and an `application/json+oembed` discovery link.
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
published post on `slop.cash` (with or without `www.`): `type` `video` with
an `iframe` of its player page for a video post, else `type` `link`, with its
title, author, provider "Slop" at `https://slop.cash`, and its cover or the
Slop share image as the thumbnail. `format=xml` is answered 501, and an
address that is not a published post 404. The player is 1280×720 at most,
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
