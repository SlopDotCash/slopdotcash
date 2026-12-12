// spec/frontend/blog.md, "Story: Read the blog"; spec/frontend/blog.md, "A page read keeps a ready page on screen, settles only with its latest read, and a failed one offers Try again"; spec/backend/blog.md, "Story: Share a post on X and embed it elsewhere"
import type { BlogPost, BlogPostSummary } from "@repo/backend/client";
import { Button, CopyButton, PageHeader, Skeleton } from "@repo/ui";
import { Newspaper, PenLine, Share2, Video } from "lucide-react";
import type { ReactNode } from "react";
import { NotFoundHead } from "../../app/notFoundHead.ts";
import { LoadFailure, openWithin } from "../admin/parts.tsx";
import { BlogBody, formatPostDate, postUrlOf, shareHrefOf, VideoPlayer } from "./BlogBody.tsx";
import type { BlogScreen } from "./flow.vibe";

const link = "font-medium text-primary underline-offset-4 hover:underline";

export function Unavailable({ what, onRetry }: { what: string; onRetry: () => void }) {
  return <LoadFailure message={`${what} could not load.`} onRetry={onRetry} retryLabel="Try again" />;
}

function Byline({ post }: { post: Pick<BlogPostSummary, "publishedAt" | "updatedAt" | "authorName"> }) {
  const date = formatPostDate(post.publishedAt ?? post.updatedAt);
  return (
    <p className="text-sm text-muted-foreground">
      {date}
      {post.authorName === "" ? null : ` · ${post.authorName}`}
    </p>
  );
}

function PostCard({ post }: { post: BlogPostSummary }) {
  const href = `/blog/${post.slug}`;
  return (
    <li>
      <a href={href} onClick={openWithin(href)} className="group grid gap-4 rounded-xl border border-border p-4 transition-colors hover:border-primary md:grid-cols-[16rem_1fr]">
        {post.cover === null ? (
          <div aria-hidden className="flex aspect-[1200/630] items-center justify-center rounded-lg bg-muted">
            <Newspaper className="size-10 text-muted-foreground" />
          </div>
        ) : (
          <img src={post.cover.url} alt="" loading="lazy" className="aspect-[1200/630] w-full rounded-lg object-cover" />
        )}
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-extrabold text-foreground group-hover:text-primary">{post.title}</h2>
          <p className="leading-body text-muted-foreground">{post.summary}</p>
          <div className="flex items-center gap-3">
            <Byline post={post} />
            {post.video === null ? null : (
              <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs font-semibold">
                <Video aria-hidden className="size-3" /> Video
              </span>
            )}
          </div>
        </div>
      </a>
    </li>
  );
}

export function BlogIndexView({ view, manage, onRetry }: { view: BlogScreen; manage: boolean; onRetry: () => void }) {
  const posts = view.posts;
  let content: ReactNode;
  if (view.page.read === "ReadFailed") content = <Unavailable what="The blog" onRetry={onRetry} />;
  else if (posts === undefined) content = <Skeleton shape="cards" label="Loading posts" />;
  else if (posts.length === 0) content = <p className="text-muted-foreground">No posts yet.</p>;
  else
    content = (
      <ul className="flex flex-col gap-4">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </ul>
    );
  return (
    <>
      <PageHeader icon={<Newspaper aria-hidden />} title="Blog" lead="Guides, explainers and news from Slop." />
      {manage ? (
        <Button asChild variant="outline" className="self-start">
          <a href="/blog/manage" onClick={openWithin("/blog/manage")}>
            <PenLine aria-hidden className="size-4" /> Manage blog
          </a>
        </Button>
      ) : null}
      {content}
    </>
  );
}

export function ShareBar({ post, onCopy }: { post: BlogPost; onCopy?: (text: string) => Promise<void> }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border pt-6">
      <Button asChild>
        <a href={shareHrefOf(post)} target="_blank" rel="noopener noreferrer">
          <Share2 aria-hidden className="size-4" /> Share on X
        </a>
      </Button>
      <CopyButton
        text={postUrlOf(post.slug)}
        label="Copy link"
        variant="labeled"
        labels={{ ready: "Copy link", copied: "Link copied.", failed: "Copy failed. Select and copy the address." }}
        {...(onCopy === undefined ? {} : { onCopy })}
      />
    </div>
  );
}

export function PostArticle({ post, children }: { post: BlogPost; children?: ReactNode }) {
  return (
    <article className="mx-auto flex w-full max-w-[72ch] flex-col gap-6">
      <header className="flex flex-col gap-3">
        <h1 className="text-heading leading-heading font-extrabold tracking-display text-foreground lg:text-4xl">{post.title}</h1>
        <Byline post={post} />
        <p className="text-lg leading-body text-muted-foreground">{post.summary}</p>
      </header>
      {post.video === null ? null : <VideoPlayer media={post.video} label={post.title} {...(post.cover === null ? {} : { poster: post.cover.url })} />}
      <BlogBody body={post.body} />
      {children}
    </article>
  );
}

export function BlogPostView({ view, onRetry, onCopy }: { view: BlogScreen; onRetry: () => void; onCopy?: (text: string) => Promise<void> }) {
  const back = (
    <a href="/blog" onClick={openWithin("/blog")} className={link}>
      Back to the blog
    </a>
  );
  if (view.page.read === "ReadMissing")
    return (
      <div className="flex flex-col items-start gap-4">
        <title>Blog · Slop</title>
        <NotFoundHead />
        <p role="alert">This post does not exist or is not published.</p>
        {back}
      </div>
    );
  if (view.page.read === "ReadFailed" && view.post === undefined) return <Unavailable what="The post" onRetry={onRetry} />;
  const post = view.post;
  if (post === undefined) return <Skeleton shape="lines" count={8} label="Loading post" />;
  return (
    <div className="mx-auto flex w-full max-w-[72ch] flex-col gap-6">
      <title>{`${post.title} · Slop`}</title>
      <nav aria-label="Breadcrumb" className="text-sm">
        {back}
      </nav>
      <PostArticle post={post}>
        <ShareBar post={post} {...(onCopy === undefined ? {} : { onCopy })} />
      </PostArticle>
    </div>
  );
}
