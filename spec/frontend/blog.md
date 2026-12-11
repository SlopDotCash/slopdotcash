# Blog pages, sharing and oEmbed

The public blog at `/blog` and the administrators' publishing tools at
`/blog/manage`, on the [blog posts and media](../backend/blog.md) the backend
owns. Neither address names a route kind of the [app shell](../app/index.md),
which opens the unknown route; the frontend shows the page the address names
instead of the not-found page.

The site footer links to `/blog` as "Blog". What the pages show. `/blog` is titled "Blog" with the line "Guides,
explainers and news from Slop." and lists every published post, newest
first: its cover (or the Slop mark), title, summary, date, author and a
"Video" badge when it has one, each linking to `/blog/<slug>`, or "No posts
yet." `/blog/<slug>` shows the title, date, author and summary, the video
player above the body when the post has a video, then the body: headings,
paragraphs with bold, italic, code and HTTPS links, bulleted and numbered
lists, quotes, code blocks, images with their alt text and caption, videos,
and X posts as a quoted card linking to the post on X. It ends with "Share on
X", whose link carries the title or the video as the [share
rule](../backend/blog.md) says, and "Copy link" ("Link copied." or "Copy failed. Select and copy the
address."). An address that names no published post shows "This post does
not exist or is not published." with a link back to the blog.

`/blog/manage` is for administrators: signed out it shows the sign-in panel
"Sign in to manage the blog.", signed in without the administrator role
"Admins only.", and otherwise every post with its status (Draft, Published,
Withdrawn), last edit and links to edit and view, and "New post"
(`/blog/manage/new`). The editor (`/blog/manage/new` and
`/blog/manage/<id>`, the post's permanent identifier) has Title, Slug (3 to 80 lowercase letters, digits and
hyphens, fixed once published), Summary (at most 300 characters), Author name,
the cover and video controls, and the body as a list of blocks. Each block has
its kind (Paragraph, Heading, Bulleted list, Numbered list, Quote, Code,
Image, Video, X post), its text, and Move up, Move down and Remove; a
formatting bar wraps the selected text in bold (`**`), italic (`*`), code
(`` ` ``) or a link (`[text](https://…)`). A preview beside the form renders
the post as readers will see it. "Save draft", "Publish", "Update" (on a
published post) and "Withdraw" send the post; "Upload video", "Upload cover"
and an image block's "Upload image" send a file in parts and show "Uploading
<n> of <total> parts" until it is stored. A refusal shows the server's message
unless it is "Internal error", else "The post could not be saved. Retry."

## Story: Read the blog

> As a visitor, I want to browse Slop's posts and read one, with its video,
> without an account.

### A blog address names the index, a post, the manage list or the editor, and nothing else

`/blog` is the index, `/blog/<slug>` a post, `/blog/manage` the manage list,
`/blog/manage/new` a new post and `/blog/manage/<id>` the editor of a post,
named by its permanent identifier so a renamed draft keeps its editor.
Whether a slug is well formed is the page's to say. Any other address under
`/blog` is not a blog page.

```quint
type BlogView = BlogIndex | BlogPost | BlogManage | BlogEditor | NotBlog
pure def blogViewOf(segments: List[str]): BlogView =
  val n = segments.length()
  val first = segments.nthOr(0, "")
  val second = segments.nthOr(1, "")
  if (first != "blog") NotBlog
  else if (n == 1) BlogIndex
  else if (n == 2 and second == "manage") BlogManage
  else if (n == 2) BlogPost
  else if (n == 3 and second == "manage") BlogEditor
  else NotBlog
pure def privateBlogView(view: BlogView): bool = view == BlogManage or view == BlogEditor
pure def lawManageIsNeverAPost(segments: List[str]): bool =
  segments == List("blog", "manage") implies blogViewOf(segments) == BlogManage
pure def lawOnlyBlogAddressesAreBlogPages(segments: List[str]): bool =
  segments.nthOr(0, "") != "blog" implies blogViewOf(segments) == NotBlog
pure val segmentsValues = Set(List(), List("blog"), List("blog", "how-slop-works"), List("blog", "manage"),
  List("blog", "manage", "new"), List("blog", "manage", "0123456789abcdef0123456789abcdef"), List("blog", "a", "b"), List("record"),
  List("blog", "how-slop-works", "extra", "x"))
```

### A page read keeps a ready page on screen, settles only with its latest read, and a failed one offers Try again

Each blog page is a lifetime of its own, begun when its address opens. A
read carries the number it answers and only the latest read of the lifetime
settles the page: ready, missing (no such published post, or no such post to
edit) or failed. A reload keeps a ready page on screen until its answer
arrives, and a failed first read shows "The blog could not load." with Try
again.

```quint
type ReadStatus = ReadLoading | ReadReady | ReadMissing | ReadFailed
type WriteNotice = NoNotice | WriteDone | WriteRefused
type BlogPage = {
  lifetime: int,
  reading: int,
  read: ReadStatus,
  loading: bool,
  writing: bool,
  notice: WriteNotice,
  uploading: bool,
  sentParts: int,
  totalParts: int
}
pure val countLimit = 9007199254740991
pure val initial: BlogPage = {
  lifetime: 1, reading: 1, read: ReadLoading, loading: true, writing: false, notice: NoNotice,
  uploading: false, sentParts: 0, totalParts: 0
}
pure def canMount(s: BlogPage): bool = s.lifetime < countLimit and s.reading < countLimit
pure def mount(s: BlogPage): BlogPage =
  { ...initial, lifetime: s.lifetime + 1, reading: s.reading + 1 }
pure def canReadAnswered(s: BlogPage, read: int, life: int): bool =
  s.loading and life == s.lifetime and read == s.reading
pure def readAnswered(s: BlogPage, ok: bool, found: bool, read: int, life: int): BlogPage =
  { ...s, loading: false,
    read: if (ok and found) ReadReady else if (ok) ReadMissing else if (s.read == ReadReady) ReadReady else ReadFailed }
pure def canRetry(s: BlogPage): bool = not(s.loading) and s.read == ReadFailed and s.reading < countLimit
pure def retry(s: BlogPage): BlogPage = { ...s, reading: s.reading + 1, loading: true, read: ReadLoading }
pure def alwaysCountsArePositive(s: BlogPage): bool = s.lifetime >= 1 and s.reading >= 1
pure def alwaysALoadingPageIsBeingRead(s: BlogPage): bool = s.read == ReadLoading implies s.loading
pure def alwaysAFailedPageIsNotLoading(s: BlogPage): bool = s.read == ReadFailed implies not(s.loading)
pure def sometimesFailedPageOffersTryAgain(s: BlogPage): bool = s.read == ReadFailed and canRetry(s)
pure def sometimesMissingPost(s: BlogPage): bool = s.read == ReadMissing
pure def sometimesReadyPageReloading(s: BlogPage): bool = s.read == ReadReady and s.loading
pure val okValues = Set(true, false)
pure val foundValues = Set(true, false)
pure val readValues = Set(1, 2, 3)
pure val lifeValues = Set(1, 2, 3)
pure val eval_witness_sometimesReadyPageReloading =
  (("readAnswered", true, true, 1, 1), "save", ("writeAnswered", true, 1))
```

## Story: Publish and edit posts

> As a Slop administrator, I want to write a post with formatting, upload its
> video and screenshots, publish it and fix it later, from the site.

### One save is in flight at a time, a success reloads the post and a refusal keeps the form

Save, Publish, Update and Withdraw each send one request, and only one is in
flight; sending clears the notice of the last answer. A success shows "Saved."
(or "Published.", "Updated.", "Withdrawn.") and reloads the post, keeping
the form on screen; a refusal shows its reason and keeps the form as it is.
An answer for an earlier lifetime is dropped.

```quint
pure def canSave(s: BlogPage): bool = not(s.writing) and s.read == ReadReady
pure def save(s: BlogPage): BlogPage = { ...s, writing: true, notice: NoNotice }
pure def canWriteAnswered(s: BlogPage, life: int): bool = s.writing and life == s.lifetime and s.reading < countLimit
pure def writeAnswered(s: BlogPage, ok: bool, life: int): BlogPage =
  { ...s, writing: false, notice: if (ok) WriteDone else WriteRefused,
    reading: if (ok) s.reading + 1 else s.reading, loading: if (ok) true else s.loading }
pure def alwaysNoNoticeBesideAWrite(s: BlogPage): bool = s.writing implies s.notice == NoNotice
pure def alwaysOnlyAReadyPageWrites(s: BlogPage): bool = s.writing implies s.read == ReadReady
pure def stepANewLifetimeDropsTheWrite(before: BlogPage, after: BlogPage): bool =
  after.lifetime != before.lifetime implies (not(after.writing) and not(after.uploading) and after.notice == NoNotice)
pure def sometimesSavedAndReloading(s: BlogPage): bool = s.notice == WriteDone and s.loading
pure def sometimesRefusedKeepsTheForm(s: BlogPage): bool = s.notice == WriteRefused and s.read == ReadReady
pure val eval_witness_sometimesSavedAndReloading = (("readAnswered", true, true, 1, 1), "save", ("writeAnswered", true, 1))
pure val eval_witness_sometimesRefusedKeepsTheForm = (("readAnswered", true, true, 1, 1), "save", ("writeAnswered", false, 1))
```

### An upload sends its parts in order, shows its progress, and one runs at a time

An upload starts only on a ready page with none running, for 1 to 64 parts.
Each part answered counts one, and the upload ends when every part is sent
and the media is completed, or at the first refusal, showing it.

```quint
pure val maxParts = 64
pure def canStartUpload(s: BlogPage, parts: int): bool =
  s.read == ReadReady and not(s.uploading) and parts >= 1 and parts <= maxParts
pure def startUpload(s: BlogPage, parts: int): BlogPage =
  { ...s, uploading: true, sentParts: 0, totalParts: parts, notice: NoNotice }
pure def canPartSent(s: BlogPage, life: int): bool = s.uploading and life == s.lifetime and s.sentParts < s.totalParts
pure def partSent(s: BlogPage, life: int): BlogPage = { ...s, sentParts: s.sentParts + 1 }
pure def canUploadEnded(s: BlogPage, life: int): bool = s.uploading and life == s.lifetime
pure def uploadEnded(s: BlogPage, ok: bool, life: int): BlogPage =
  { ...s, uploading: false, notice: if (ok and s.sentParts == s.totalParts) WriteDone else WriteRefused }
pure def alwaysProgressIsWithinTheUpload(s: BlogPage): bool =
  s.sentParts >= 0 and s.sentParts <= s.totalParts and s.totalParts <= maxParts
pure def sometimesUploadHalfway(s: BlogPage): bool = s.uploading and s.sentParts >= 1 and s.sentParts < s.totalParts
pure val partsValues = Set(0, 1, 2, 64, 65)
pure val eval_witness_sometimesUploadHalfway =
  (("readAnswered", true, true, 1, 1), ("startUpload", 2), ("partSent", 1))
```
