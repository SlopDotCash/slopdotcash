import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { loginPath } from "../src/platform/environment.ts";
import { clip, cover } from "./support/blog/media.ts";
import { at, named, shown, signIn, signOut, site } from "./support/ui/browser.ts";

const users = {
  ada: { id: 1001, login: "octo-ada" },
  root: { id: 9001, login: "octo-root" },
} as const;

const heading = (name: string) => named("heading", name, { level: 1 });
const postsOf = () => site.sql("SELECT id, slug, title, status, revision, cover_media_id IS NOT NULL AS cover, video_media_id IS NOT NULL AS video FROM blog_posts ORDER BY created_at");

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
    await site.click(named("link", "Back to the blog"));
    await at("/blog");
    expect((await site.open("/blog/manage")).status).toBe(200);
    await shown(heading("Manage blog")).toMatchObject({ visible: true });
    await shown({ text: "Sign in to manage the blog." }).toMatchObject({ visible: true });
    await shown(named("link", "Sign in with GitHub")).toMatchObject({ href: loginPath("/blog/manage") });
    expect((await site.sent()).filter((sent) => sent.path.startsWith("/api/v1/blog/manage"))).toEqual([]);
  });
});

// spec/frontend/blog.md, "Story: Publish and edit posts"; spec/backend/blog.md, "Story: Write, publish and edit a post"; spec/backend/blog.md, "Story: Upload a video or image to R2 and attach it"; spec/backend/blog.md, "Story: Share a post on X and embed it elsewhere"
describe("Publish and edit posts", () => {
  // spec/backend/blog.md, "Only an administrator creates, edits, renames, publishes, withdraws or attaches media to a post"; spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"; spec/frontend/blog.md, "An upload sends its parts in order, shows its progress, and one runs at a time"; spec/backend/blog.md, "A post's address never changes once it has been published"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
  it("an admin publishes, edits and withdraws a video post", async () => {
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
    const [draft] = await postsOf();
    await at(`/blog/manage/${String(draft?.id)}`);
    await shown(named("textbox", "Title")).toMatchObject({ value: "How Slop works" });
    expect(draft).toMatchObject({ slug: "how-slop-works", status: "draft", cover: 0, video: 0 });

    await site.upload({ label: "Upload cover" }, cover);
    await shown({ text: "Uploaded." }).toMatchObject({ visible: true });
    await site.upload({ label: "Upload video" }, clip);
    await shown({ text: "Video attached." }).toMatchObject({ visible: true });
    await shown(named("button", "Remove video")).toMatchObject({ visible: true });
    await site.click(named("button", "Publish"));
    await shown({ text: "Published." }).toMatchObject({ visible: true });
    await shown(named("button", "Update")).toMatchObject({ visible: true });
    await shown(named("textbox", "Slug")).toMatchObject({ disabled: true });
    expect(await postsOf()).toMatchObject([{ status: "published", cover: 1, video: 1 }]);

    await site.fill(named("textbox", "Title"), "How Slop really works");
    await site.click(named("button", "Update"));
    await shown({ text: "Saved." }).toMatchObject({ visible: true });
    await signOut(users.root.login);

    expect((await site.open("/blog")).status).toBe(200);
    await shown(named("link", "How Slop really works", { exact: false })).toMatchObject({ visible: true, href: "/blog/how-slop-works" });
    await shown({ text: "Video", exact: true }).toMatchObject({ visible: true });
    await site.click(named("link", "How Slop really works", { exact: false }));
    await at("/blog/how-slop-works");
    await shown(heading("How Slop really works")).toMatchObject({ visible: true });
    await shown({ text: "Point your agent at slop.cash." }).toMatchObject({ visible: true });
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
  });
});
