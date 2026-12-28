// @vitest-environment happy-dom
// spec/backend/blog.md, "Only an administrator creates, edits, renames, publishes, withdraws or attaches media to a post"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { blogRuntime, saveBlog, watchBlog } from "../src/screens/blog/runtime.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";

const route: Route = { kind: "Blog", target: { view: "BlogEditor", id: undefined } };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const post = {
  id: "0123456789abcdef0123456789abcdef",
  slug: "hello",
  title: "Hello",
  summary: "A summary",
  authorName: "Slop",
  body: [{ kind: "paragraph", text: "Body" }],
  status: "draft",
  everPublished: false,
  revision: 1,
  publishedAt: null,
  updatedAt: "2026-12-29T03:00:00.000Z",
  cover: null,
  video: null,
};

describe("blog writes expected actor", () => {
  it("names the administrator who opened the editor, so an account switch cannot publish as another admin (spec/backend/blog.md, \"Only an administrator creates, edits, renames, publishes, withdraws or attaches media to a post\")", async () => {
    const seen: Array<{ path: string; expected: string | null }> = [];
    const fetcher: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      if (path === "/api/v1/project-session") return json(200, { session: { githubId: "7", githubLogin: "octo", admin: true } });
      seen.push({ path, expected: request.headers.get("x-slop-expected-github-id") });
      if (path === "/api/v1/blog/manage/posts") return json(200, { post });
      if (path === `/api/v1/blog/manage/posts/${post.id}`) return json(200, { post });
      return json(404, { error: "not_found" });
    };
    const runtime: PageRuntime = ManagedRuntime.make(
      Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)),
    );
    try {
      await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
      const section = blogRuntime(runtime, { view: "BlogEditor", id: undefined });
      const watching = section.runFork(watchBlog(() => undefined));
      await new Promise((resolve) => setTimeout(resolve, 50));
      const saved = await section
        .runPromise(
          saveBlog(
            { slug: "hello", title: "Hello", summary: "A summary", authorName: "Slop", body: [{ kind: "paragraph", text: "Body" }], coverMediaId: null },
            { publishAt: null },
            "7",
          ),
        )
        .catch((error: unknown) => error);
      await watching.interrupt().pipe(Effect.runPromise);
      expect(seen).toContainEqual({ path: "/api/v1/blog/manage/posts", expected: "7" });
      expect(saved).toMatchObject({ id: post.id });
    } finally {
      await runtime.dispose();
    }
  });
});
