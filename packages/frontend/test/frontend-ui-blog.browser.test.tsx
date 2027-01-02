import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { loginPath } from "../src/platform/environment.ts";
import { clip, cover } from "./support/blog/media.ts";
import { at, named, shown, signIn, signOut, site } from "./support/ui/browser.ts";

const users = {
  ada: { id: 1001, login: "octo-ada" },
  root: { id: 9001, login: "octo-root" },
} as const;

const heading = (name: string) => named("heading", name, { level: 1 });
const localInput = (days: number) => {
  const at = new Date(Date.now() + days * 86_400_000);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const moment = (local: string) => new Date(local).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
const titled = (title: string) => expect.poll(() => site.title()).toBe(title);
const bodyOf = () => site.sql("SELECT (SELECT group_concat(json_extract(value, '$.kind')) FROM json_each(body_json)) AS kinds, (SELECT group_concat(json_extract(value, '$.alt')) FROM json_each(body_json)) AS alts FROM blog_posts ORDER BY created_at");
const mediaOf = () => site.sql("SELECT kind, content_type, size_bytes, part_count, status, (SELECT count(*) FROM blog_media_parts WHERE media_id = blog_media.id) AS parts FROM blog_media ORDER BY kind");
const postsOf = () => site.sql("SELECT id, slug, title, status, revision, published_at, cover_media_id IS NOT NULL AS cover, video_media_id IS NOT NULL AS video FROM blog_posts ORDER BY created_at");

beforeEach(async () => {
  await site.start();
  for (const user of Object.values(users)) await site.user(user.id, user.login);
  await site.allow("^404 GET /api/v1/blog/posts/", "^console Failed to load resource: the server responded with a status of 404");
});

afterEach(async () => {
  expect(await site.popups()).toBe(0);
  expect(await site.diagnostics()).toEqual({ console: [], failed: [] });
});

afterAll(() => site.stop());

// spec/frontend/blog.md, "Story: Read the blog"
describe("Read the blog", () => {
  // spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"; spec/frontend/blog.md, "A page read keeps a ready page on screen, settles only with its latest read, and a failed one offers Try again"
  it("the blog opens without an account, says when it is empty and names a missing post", async () => {
    expect((await site.open("/blog")).status).toBe(200);
    await shown(heading("Blog")).toMatchObject({ visible: true });
    await shown({ text: "Guides, explainers and news from Slop." }).toMatchObject({ visible: true });
    await shown({ text: "No posts yet." }).toMatchObject({ visible: true });
    await shown(named("link", "Blog")).toMatchObject({ href: "/blog" });
    expect((await site.open("/blog/no-such-post")).status).toBe(200);
    await shown({ text: "This post does not exist or is not published." }).toMatchObject({ visible: true });
    await titled("Blog · Slop");
    await site.click(named("link", "Back to the blog"));
    await at("/blog");
    await shown(named("link", "Manage blog")).toMatchObject({ count: 0 });
    expect((await site.open("/blog/manage")).status).toBe(200);
    await shown(heading("Manage blog")).toMatchObject({ visible: true });
    await shown({ text: "Sign in to manage the blog." }).toMatchObject({ visible: true });
    await shown(named("link", "Sign in with GitHub")).toMatchObject({ href: loginPath("/blog/manage") });
    expect((await site.sent()).filter((sent) => sent.path.startsWith("/api/v1/blog/manage"))).toEqual([]);
  });
});

// spec/frontend/blog.md, "Story: Publish and edit posts"; spec/backend/blog.md, "Story: Write, publish and edit a post"; spec/backend/blog.md, "Story: Schedule a post and hear when it is live"; spec/backend/blog.md, "Story: Upload a video or image to R2 and attach it"; spec/backend/blog.md, "Story: Share a post on X and embed it elsewhere"
describe("Publish and edit posts", () => {
  // spec/backend/blog.md, "Only an administrator creates, edits, renames, publishes, withdraws or attaches media to a post"; spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"; spec/frontend/blog.md, "An upload sends its parts in order, shows its progress, and one runs at a time"; spec/backend/blog.md, "A post's address never changes once it has been published"; spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"; spec/backend/blog.md, "The administrators are emailed once, when a post is first live, and never again"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
  it("an admin uploads a video, schedules, publishes, edits, withdraws and republishes a post", async () => {
    await site.allow("^400 POST /api/v1/blog/manage/posts/[0-9a-f]{32}/actions$", "^console Failed to load resource: the server responded with a status of 400");
    await signIn(users.ada.login, "/blog/manage");
    await shown({ text: "Admins only." }).toMatchObject({ visible: true });
    await signOut(users.ada.login);

    await signIn(users.root.login, "/blog/manage");
    await shown({ text: "No posts yet." }).toMatchObject({ visible: true });
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await shown(heading("New post")).toMatchObject({ visible: true });
    await shown({ text: "Save the draft to upload media." }).toMatchObject({ visible: true });
    await site.fill(named("textbox", "Title"), "How Slop works");
    await site.fill(named("textbox", "Slug"), "how-slop-works");
    await site.fill(named("textbox", "Summary"), "Contributors earn Points for work maintainers accept.");
    await site.fill(named("textbox", "Block 1 text"), "Point your agent at slop.cash.");
    await site.click(named("button", "Save draft"));
    await shown(heading("Edit post")).toMatchObject({ visible: true });
    await shown({ text: "Saved." }).toMatchObject({ visible: true });
    const [draft] = await postsOf();
    await at(`/blog/manage/${String(draft?.id)}`);
    await shown(named("textbox", "Title")).toMatchObject({ value: "How Slop works" });
    expect(draft).toMatchObject({ slug: "how-slop-works", status: "draft", cover: 0, video: 0 });

    await site.upload({ label: "Upload video" }, { ...clip, name: "too-large.webm", sizeBytes: 513 * 1024 * 1024 });
    await shown({ text: "A video can be at most 512 MiB, and an image at most 8 MiB." }).toMatchObject({ visible: true });
    expect((await site.sent()).filter((sent) => sent.path.startsWith("/api/v1/blog/manage/media"))).toEqual([]);

    await site.upload({ label: "Upload cover" }, cover);
    await shown({ text: "Uploaded." }).toMatchObject({ visible: true });
    await site.hold("POST", "/api/v1/blog/manage/media");
    await site.upload({ label: "Upload video" }, clip);
    await shown({ text: "Uploading 0 of 1 parts" }).toMatchObject({ visible: true });
    await shown(named("button", "Save draft")).toMatchObject({ disabled: true });
    await site.release("POST", "/api/v1/blog/manage/media");
    await shown({ text: "Video attached." }).toMatchObject({ visible: true });
    await shown(named("button", "Remove video")).toMatchObject({ visible: true });
    await shown({ label: "How Slop works", within: named("region", "Preview") }).toMatchObject({ visible: true });
    expect(await mediaOf()).toEqual([
      { kind: "image", content_type: "image/png", size_bytes: cover.bytes.length, part_count: 1, status: "stored", parts: 1 },
      { kind: "video", content_type: "video/webm", size_bytes: clip.bytes.length, part_count: 1, status: "stored", parts: 1 },
    ]);

    await site.click(named("button", "Add block"));
    await site.select({ label: "Block 2 kind" }, "Image");
    await site.click(named("button", "Add block"));
    await site.hold("POST", "/api/v1/blog/manage/media");
    await site.upload({ label: "Upload image" }, cover);
    await shown({ text: "Uploading 0 of 1 parts" }).toMatchObject({ visible: true });
    await site.fill(named("textbox", "Alt text"), "The Slop mark");
    await site.fill(named("textbox", "Block 1 text"), "Point your agent at slop.cash today.");
    await site.release("POST", "/api/v1/blog/manage/media");
    await shown({ text: "Uploaded." }).toMatchObject({ visible: true });
    await shown(named("textbox", "Alt text")).toMatchObject({ value: "The Slop mark" });
    await shown(named("textbox", "Block 1 text")).toMatchObject({ value: "Point your agent at slop.cash today." });
    await shown({ ...named("img", "The Slop mark"), within: named("region", "Preview") }).toMatchObject({ visible: true });

    const publishDate = { label: "Publish date" };
    const [first, second, third, fourth] = [localInput(2), localInput(4), localInput(6), localInput(8)];
    await shown(named("button", "Publish")).toMatchObject({ visible: true });
    await site.fill(publishDate, localInput(1200));
    await site.click(named("button", "Schedule"));
    await shown(named("alert")).toMatchObject({ visible: true });
    expect(await postsOf()).toMatchObject([{ status: "draft", cover: 1, video: 1 }]);
    await site.fill(publishDate, first);
    await site.click(named("button", "Schedule"));
    await shown({ text: "Scheduled." }).toMatchObject({ visible: true });
    await shown({ text: moment(first) }).toMatchObject({ visible: true });
    await shown(publishDate).toMatchObject({ value: first });
    await shown(named("textbox", "Slug")).toMatchObject({ disabled: true });
    expect(await postsOf()).toMatchObject([{ status: "published", published_at: new Date(first).toISOString() }]);
    expect(await bodyOf()).toEqual([{ kinds: "paragraph,image", alts: "The Slop mark" }]);
    await site.fill(publishDate, second);
    await site.click(named("button", "Change date"));
    await shown({ text: moment(second) }).toMatchObject({ visible: true });
    await site.fill(named("textbox", "Summary"), "Contributors earn Points for accepted work.");
    await site.click(named("button", "Update"));
    await shown({ text: "Updated." }).toMatchObject({ visible: true });
    expect(await postsOf()).toMatchObject([{ status: "published", published_at: new Date(second).toISOString() }]);
    await site.fill(publishDate, fourth);
    await site.press("Enter");
    await shown({ text: moment(fourth) }).toMatchObject({ visible: true });
    expect(await postsOf()).toMatchObject([{ status: "published", published_at: new Date(fourth).toISOString() }]);
    await site.fill(publishDate, third);
    await site.click(named("button", "Update"));
    await shown({ text: moment(third) }).toMatchObject({ visible: true });
    await site.fill(publishDate, "");
    await site.click(named("button", "Update"));
    await shown(publishDate).toMatchObject({ value: third });
    await shown({ text: "Updated." }).toMatchObject({ visible: true });
    expect(await postsOf()).toMatchObject([{ status: "published", published_at: new Date(third).toISOString() }]);

    await site.open("/blog", "reader");
    await shown({ text: "No posts yet." }).toMatchObject({ visible: true });
    await site.open("/blog/how-slop-works", "reader");
    await shown({ text: "This post does not exist or is not published." }).toMatchObject({ visible: true });
    await site.open("/blog/manage", "main");
    await shown({ text: "Scheduled", exact: true }).toMatchObject({ visible: true });
    await shown({ text: moment(third) }).toMatchObject({ visible: true });
    await shown(named("link", "View")).toMatchObject({ count: 0 });
    await site.click(named("link", "Edit"));
    await at(`/blog/manage/${String(draft?.id)}`);
    await shown(publishDate).toMatchObject({ value: third });
    await site.click(named("button", "Publish now"));
    await shown({ text: "Published.", exact: true }).toMatchObject({ visible: true });
    await shown(publishDate).toMatchObject({ count: 0 });
    await shown(named("button", "Update")).toMatchObject({ visible: true });
    await shown(named("textbox", "Slug")).toMatchObject({ disabled: true });
    expect(await postsOf()).toMatchObject([{ status: "published", cover: 1, video: 1 }]);

    await site.fill(named("textbox", "Title"), "How Slop really works");
    await site.click(named("button", "Update"));
    await shown({ text: "Updated." }).toMatchObject({ visible: true });
    await site.sql("UPDATE blog_posts SET notice_state = 'claimed', notice_at = published_at");
    await site.sql("UPDATE blog_posts SET notice_state = 'sent', notice_sent = 2");
    await site.open("/blog/manage");
    await shown({ text: "Published", exact: true }).toMatchObject({ visible: true });
    await shown({ text: "Emailed 2" }).toMatchObject({ visible: true });
    await signOut(users.root.login);

    expect((await site.open("/blog")).status).toBe(200);
    await shown(named("link", "How Slop really works", { exact: false })).toMatchObject({ visible: true, href: "/blog/how-slop-works" });
    await shown({ text: "Video", exact: true }).toMatchObject({ visible: true });
    await site.click(named("link", "How Slop really works", { exact: false }));
    await at("/blog/how-slop-works");
    await shown(heading("How Slop really works")).toMatchObject({ visible: true });
    await titled("How Slop really works · Slop");
    await shown({ text: "Point your agent at slop.cash today." }).toMatchObject({ visible: true });
    await shown({ label: "How Slop really works" }).toMatchObject({ visible: true });
    await shown({ text: "Emailed" }).toMatchObject({ count: 0 });
    await shown(named("link", "Share on X")).toMatchObject({ href: `https://x.com/intent/post?url=${encodeURIComponent("https://slop.cash/blog/how-slop-works")}` });
    await shown(named("button", "Copy link")).toMatchObject({ visible: true });

    await signIn(users.root.login, `/blog/manage/${String(draft?.id)}`);
    await site.click(named("button", "Remove video"));
    await shown({ text: "Video removed." }).toMatchObject({ visible: true });
    await site.click(named("button", "Withdraw"));
    await shown({ text: "Withdrawn." }).toMatchObject({ visible: true });
    expect(await postsOf()).toMatchObject([{ status: "withdrawn", video: 0 }]);
    await site.open("/blog/how-slop-works");
    await shown({ text: "This post does not exist or is not published." }).toMatchObject({ visible: true });

    const [withdrawn] = await postsOf();
    await site.open(`/blog/manage/${String(draft?.id)}`);
    await site.click(named("button", "Publish"));
    await shown({ text: "Published.", exact: true }).toMatchObject({ visible: true });
    expect(await postsOf()).toMatchObject([{ status: "published", published_at: withdrawn?.published_at }]);

    await site.fail("GET", "/api/v1/blog/manage/posts", 503, { error: "unavailable" });
    await site.allow("^503 GET /api/v1/blog/manage/posts$", "^console Failed to load resource: the server responded with a status of 503");
    await site.click(named("link", "All posts"));
    await at("/blog/manage");
    await shown(named("button", "Try again")).toMatchObject({ visible: true });
    await site.unfail("GET", "/api/v1/blog/manage/posts");
    await site.click(named("button", "Try again"));
    for (const [title, slug, posts] of [["A second post", "second-post", 2], ["A third post", "third-post", 3]] as const) {
      await site.click(named("link", "New post"));
      await at("/blog/manage/new");
      await shown(named("textbox", "Title")).toMatchObject({ value: "" });
      await shown({ text: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), within: named("region", "Preview") }).toMatchObject({ visible: true });
      await shown({ text: "1970", within: named("region", "Preview") }).toMatchObject({ count: 0 });
      await site.fill(named("textbox", "Title"), title);
      await site.fill(named("textbox", "Slug"), slug);
      await site.fill(named("textbox", "Summary"), "Another post.");
      await site.fill(named("textbox", "Block 1 text"), "More.");
      await site.click(named("button", "Save draft"));
      await shown(heading("Edit post")).toMatchObject({ visible: true });
      await shown(named("textbox", "Title")).toMatchObject({ value: title });
      expect(await postsOf()).toHaveLength(posts);
      await site.click(named("link", "All posts"));
      await at("/blog/manage");
      await shown(named("link", "Edit")).toMatchObject({ count: posts });
    }
    const latest = (await postsOf()).at(-1);
    await site.open(`/blog/manage/${String(latest?.id)}`);
    await site.fill(publishDate, first);
    await site.click(named("button", "Schedule"));
    await shown({ text: "Scheduled." }).toMatchObject({ visible: true });
    await site.sql("UPDATE blog_posts SET published_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 minute') WHERE id = ?", String(latest?.id));
    await site.click(named("button", "Publish now"));
    await shown({ text: "This post is already live." }).toMatchObject({ visible: true });
    await shown(named("button", "Update")).toMatchObject({ visible: true });
    await shown(publishDate).toMatchObject({ count: 0 });
    await site.open("/blog");
    await shown(named("link", "A third post", { exact: false })).toMatchObject({ visible: true });
    await shown(named("link", "Manage blog")).toMatchObject({ href: "/blog/manage" });
  });

  // spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"
  it("a late save answer for a new post does not pull the admin out of the next new post", async () => {
    await signIn(users.root.login, "/blog/manage");
    await shown({ text: "No posts yet." }).toMatchObject({ visible: true });
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await site.fill(named("textbox", "Title"), "Post A");
    await site.fill(named("textbox", "Slug"), "post-a");
    await site.fill(named("textbox", "Summary"), "First.");
    await site.fill(named("textbox", "Block 1 text"), "Alpha.");
    await site.hold("POST", "/api/v1/blog/manage/posts");
    await site.click(named("button", "Save draft"));
    await site.click(named("link", "All posts"));
    await at("/blog/manage");
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await shown(named("textbox", "Title")).toMatchObject({ value: "" });
    await site.fill(named("textbox", "Title"), "Post B unsaved");
    await site.fill(named("textbox", "Slug"), "post-b");
    await site.fill(named("textbox", "Summary"), "Second.");
    await site.fill(named("textbox", "Block 1 text"), "Beta unsaved.");
    await site.release("POST", "/api/v1/blog/manage/posts");
    await shown({ text: "Saved.", exact: true }).toMatchObject({ count: 0 });
    await at("/blog/manage/new");
    await shown(heading("New post")).toMatchObject({ visible: true });
    await shown(named("textbox", "Title")).toMatchObject({ value: "Post B unsaved" });
    await shown(named("textbox", "Block 1 text")).toMatchObject({ value: "Beta unsaved." });
    expect(await postsOf()).toMatchObject([{ slug: "post-a", title: "Post A", status: "draft" }]);
  });

  // spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"
  it("leaving while a new post is created does not publish it when the answer arrives", async () => {
    await signIn(users.root.login, "/blog/manage");
    await shown({ text: "No posts yet." }).toMatchObject({ visible: true });
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await site.fill(named("textbox", "Title"), "Post P");
    await site.fill(named("textbox", "Slug"), "post-p");
    await site.fill(named("textbox", "Summary"), "Publish later.");
    await site.fill(named("textbox", "Block 1 text"), "Pi.");
    await site.hold("POST", "/api/v1/blog/manage/posts");
    await site.click(named("button", "Publish"));
    await site.click(named("link", "All posts"));
    await at("/blog/manage");
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await site.fill(named("textbox", "Title"), "Post Q unsaved");
    await site.release("POST", "/api/v1/blog/manage/posts");
    await shown({ text: "Published.", exact: true }).toMatchObject({ count: 0 });
    await at("/blog/manage/new");
    await shown(named("textbox", "Title")).toMatchObject({ value: "Post Q unsaved" });
    expect(await postsOf()).toMatchObject([{ slug: "post-p", title: "Post P", status: "draft" }]);
  });

  // spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"
  it("leaving while a new post is publishing does not pull the admin out of the next new post", async () => {
    await signIn(users.root.login, "/blog/manage");
    await shown({ text: "No posts yet." }).toMatchObject({ visible: true });
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await site.fill(named("textbox", "Title"), "Post R");
    await site.fill(named("textbox", "Slug"), "post-r");
    await site.fill(named("textbox", "Summary"), "Publish now.");
    await site.fill(named("textbox", "Block 1 text"), "Rho.");
    await site.hold("POST", "/api/v1/blog/manage/posts");
    await site.click(named("button", "Publish"));
    await expect.poll(async () => (await postsOf()).length, { timeout: 30_000 }).toBe(1);
    const [created] = await postsOf();
    const actions = `/api/v1/blog/manage/posts/${String(created?.id)}/actions`;
    await site.hold("POST", actions);
    await site.release("POST", "/api/v1/blog/manage/posts");
    await expect.poll(async () => (await postsOf())[0]?.status, { timeout: 30_000 }).toBe("published");
    await site.click(named("link", "All posts"));
    await at("/blog/manage");
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await site.fill(named("textbox", "Title"), "Post S unsaved");
    await site.release("POST", actions);
    await shown({ text: "Published.", exact: true }).toMatchObject({ count: 0 });
    await at("/blog/manage/new");
    await shown(heading("New post")).toMatchObject({ visible: true });
    await shown(named("textbox", "Title")).toMatchObject({ value: "Post S unsaved" });
    expect(await postsOf()).toMatchObject([{ slug: "post-r", title: "Post R", status: "published" }]);
  });

  // spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"
  it("a normal first save of a new post still moves to its editor", async () => {
    await signIn(users.root.login, "/blog/manage");
    await site.click(named("link", "New post"));
    await at("/blog/manage/new");
    await site.fill(named("textbox", "Title"), "Post C");
    await site.fill(named("textbox", "Slug"), "post-c");
    await site.fill(named("textbox", "Summary"), "Third.");
    await site.fill(named("textbox", "Block 1 text"), "Gamma.");
    await site.click(named("button", "Save draft"));
    await shown(heading("Edit post")).toMatchObject({ visible: true });
    await shown({ text: "Saved." }).toMatchObject({ visible: true });
    const [draft] = await postsOf();
    await at(`/blog/manage/${String(draft?.id)}`);
    await shown(named("textbox", "Title")).toMatchObject({ value: "Post C" });
  });
});
