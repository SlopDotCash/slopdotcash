// spec/frontend/blog.md, "Story: Read the blog"; spec/frontend/blog.md, "Story: Publish and edit posts"; spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"
import type { BlogMedia, BlogPostFields } from "@repo/backend/client";
import { PageHeader } from "@repo/ui";
import { Lock, PenLine } from "lucide-react";
import { type ReactNode, useState } from "react";
import { initial } from "../../../gen/frontend__blog.ts";
import { PageShell } from "../../app/PageShell.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { SignInPanel } from "../../app/SignInPanel.tsx";
import { navigateWithin, useAddress } from "../../app/useAddress.ts";
import { loginHrefFor, useSession } from "../../app/useSession.ts";
import { writeClipboard } from "../../platform/navigatorClipboard.ts";
import { useView } from "../account/useView.ts";
import { BlogEditor, BlogManageView } from "./BlogManage.tsx";
import { BlogIndexView, BlogPostView } from "./BlogViews.tsx";
import type { BlogScreen, MediaUse, Publishing } from "./flow.vibe";
import type { BlogTarget } from "./target.ts";
import { actOnBlog, announceBlog, blogRuntime, retryBlog, saveBlog, uploadBlogMedia, watchBlog } from "./runtime.vibe";

function Section({ runtime, target }: { runtime: PageRuntime; target: BlogTarget }) {
  const session = useSession(runtime)?.view;
  const admin = session?.status === "signedIn" && session.session.admin;
  const actor = session?.status === "signedIn" ? session.session.githubId : "";
  const section = blogRuntime(runtime, target);
  const live = useView(section, watchBlog);
  const [before] = useState(live?.page.lifetime);
  const view: BlogScreen = live === undefined || live.page.lifetime === before ? { target, page: initial, posts: undefined, post: undefined, done: undefined, problem: undefined } : live;
  const onRetry = () => void section.runPromiseExit(retryBlog());
  switch (target.view) {
    case "BlogIndex":
      return <BlogIndexView view={view} manage={admin} onRetry={onRetry} />;
    case "BlogPost":
      return <BlogPostView view={view} onRetry={onRetry} onCopy={writeClipboard} />;
    case "BlogManage":
      return <BlogManageView view={view} onRetry={onRetry} />;
    case "BlogEditor": {
      const onSave = (fields: BlogPostFields, publishing: Publishing | undefined) => {
        void section.runPromise(saveBlog(fields, publishing, actor)).then(async (saved) => {
          if (target.id !== undefined || saved === undefined) return;
          await blogRuntime(runtime, { view: "BlogEditor", id: saved.id }).runPromise(announceBlog(saved.done));
          navigateWithin(`/blog/manage/${saved.id}`);
        });
      };
      const onUpload = (file: File, use: MediaUse): Promise<BlogMedia | undefined> => section.runPromise(uploadBlogMedia(file, use, actor));
      return <BlogEditor key={`${actor}:${target.id === undefined ? "new" : (view.post?.id ?? "loading")}`} view={view} onSave={onSave} onAct={(action) => void section.runPromiseExit(actOnBlog(action, actor))} onUpload={onUpload} onRetry={onRetry} />;
    }
    default: {
      const _exhaustive: never = target;
      return _exhaustive;
    }
  }
}

function ManageGate({ runtime, title, children }: { runtime: PageRuntime; title: string; children: ReactNode }) {
  const shown = useSession(runtime);
  const address = useAddress();
  const header = <PageHeader icon={<PenLine aria-hidden />} title={title} />;
  if (shown === undefined)
    return (
      <>
        {header}
        <SignInPanel view={{ status: "checking" }} href="/login" purpose="Sign in to manage the blog." />
      </>
    );
  if (shown.view.status !== "signedIn")
    return (
      <>
        {header}
        <SignInPanel view={shown.view} href={loginHrefFor(shown, address)} purpose="Sign in to manage the blog." />
      </>
    );
  if (!shown.view.session.admin)
    return (
      <>
        {header}
        <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <Lock aria-hidden className="size-4" /> Admins only.
        </p>
      </>
    );
  return (
    <>
      {header}
      {children}
    </>
  );
}

export function BlogPage({ runtime, target }: { runtime: PageRuntime; target: BlogTarget }) {
  const section = <Section key={JSON.stringify(target)} runtime={runtime} target={target} />;
  if (target.view === "BlogIndex" || target.view === "BlogPost")
    return (
      <PageShell width="lg" gap="6">
        {section}
      </PageShell>
    );
  return (
    <PageShell width={target.view === "BlogEditor" ? "shell" : "lg"} gap="6">
      <ManageGate runtime={runtime} title={target.view === "BlogManage" ? "Manage blog" : target.id === undefined ? "New post" : "Edit post"}>
        {section}
      </ManageGate>
    </PageShell>
  );
}
