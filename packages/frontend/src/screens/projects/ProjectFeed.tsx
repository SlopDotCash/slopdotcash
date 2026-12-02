// spec/frontend/projectFeed.md, "The feed section shows only for a listed project whose read succeeded with a post, and a project off the list is never asked for"
import { buttonVariants, Card, cn, ExternalLink, sectionTitle } from "@repo/ui";
import { MessageCircle, MessagesSquare } from "lucide-react";
import { feedAccountsOf } from "../../../gen/backend__projectFeed.ts";
import { type FeedStatus, feedSectionShown, repliesShown } from "../../../gen/frontend__projectFeed.ts";
import type { ReadStatus } from "../../../gen/frontend__requests.ts";
import { blueskyProfiles, type FeedPost, type ProjectFeedAnswer } from "../../reads/projectFeed.vibe";
import type { Shown } from "../home/listing.ts";
import { formatDate } from "./summary.ts";

export type ProjectFeedProps = {
  projectId: string;
  feed: Shown<ProjectFeedAnswer>;
};

const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";

/** @throws {never} */
function replyCount(count: number): string {
  if (count === 0) return "No replies yet";
  return count === 1 ? "1 reply" : `${count} replies`;
}

/** @throws {never} */
function statusOf(status: ReadStatus): FeedStatus {
  if (status === "Current" || status === "Stale") return "FeedReady";
  return status === "Idle" || status === "Loading" ? "FeedLoading" : "FeedFailed";
}

function Post({ post, handle }: { post: FeedPost; handle: string }) {
  const posted = formatDate(post.postedAt);
  return (
    <Card asChild className="gap-4 p-5">
      <article>
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted-foreground">
          <span className="font-semibold break-all text-foreground">@{handle}</span>
          <span aria-hidden="true">·</span>
          <ExternalLink href={post.url} className={linkClass}>
            <time dateTime={post.postedAt}>{posted}</time>
          </ExternalLink>
          {post.repostOf === null ? null : <span className="break-all">· reposted from @{post.repostOf}</span>}
        </p>
        <p className="text-lg leading-snug break-words whitespace-pre-line text-foreground">{post.text}</p>
        {repliesShown(post.replies.length) ? (
          <ul aria-label="Replies" className="flex flex-col gap-3 border-l-2 border-primary pl-4">
            {post.replies.map((reply) => (
              <li key={reply.key} className="flex flex-col gap-1 break-words">
                <span className={reply.byProject ? "text-sm font-semibold text-foreground" : "text-sm text-muted-foreground"}>@{reply.handle}</span>
                <span className="text-foreground">{reply.text}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border pt-4">
          <span className="text-sm text-muted-foreground">{replyCount(post.replies.length)}</span>
          <ExternalLink href={post.url} label={`Reply on Bluesky to the post of ${posted}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            <MessageCircle aria-hidden="true" />
            Reply on Bluesky
          </ExternalLink>
        </div>
      </article>
    </Card>
  );
}

export function ProjectFeed({ projectId, feed }: ProjectFeedProps) {
  const [account] = feedAccountsOf(projectId);
  const posts = feed.value?.posts ?? [];
  if (account === undefined || !feedSectionShown(projectId, statusOf(feed.status), posts.length)) return null;
  return (
    <section aria-label="Conversation" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-2">
          <h2 className={cn(sectionTitle, "flex items-center gap-3")}>
            <MessagesSquare aria-hidden="true" className="size-6 shrink-0 text-primary" />
            Conversation
          </h2>
          <p className="text-sm text-muted-foreground">
            Posts from <span className="break-all">@{account.handle}</span> on Bluesky. Reply there and your reply shows here.
          </p>
        </div>
        <ExternalLink href={`${blueskyProfiles}${account.handle}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
          Follow on Bluesky
        </ExternalLink>
      </div>
      <ul className="flex flex-col gap-4">
        {posts.map((post) => (
          <li key={post.url}>
            <Post post={post} handle={account.handle} />
          </li>
        ))}
      </ul>
    </section>
  );
}
