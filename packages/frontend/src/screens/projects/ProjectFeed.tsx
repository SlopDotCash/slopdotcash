// spec/frontend/projectFeed.md, "The feed section shows only for a listed project whose read succeeded with a post, and a project off the list is never asked for"
import { ExternalLink, sectionTitle } from "@repo/ui";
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
function statusOf(status: ReadStatus): FeedStatus {
  if (status === "Current" || status === "Stale") return "FeedReady";
  return status === "Idle" || status === "Loading" ? "FeedLoading" : "FeedFailed";
}

function Post({ post }: { post: FeedPost }) {
  return (
    <article className="flex flex-col gap-3 py-5">
      <p className="text-sm text-muted-foreground">
        <ExternalLink href={post.url} className={linkClass}>
          <time dateTime={post.postedAt}>{formatDate(post.postedAt)}</time>
        </ExternalLink>
        {post.repostOf === null ? null : ` · reposted from @${post.repostOf}`}
      </p>
      <p className="break-words whitespace-pre-line text-foreground">{post.text}</p>
      {repliesShown(post.replies.length) ? (
        <ul aria-label="Replies" className="flex flex-col gap-3 border-l-2 border-border pl-4">
          {post.replies.map((reply) => (
            <li key={reply.key} className="flex flex-col gap-1 break-words">
              <span className={reply.byProject ? "text-sm font-semibold text-foreground" : "text-sm text-muted-foreground"}>@{reply.handle}</span>
              <span className="text-foreground">{reply.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

export function ProjectFeed({ projectId, feed }: ProjectFeedProps) {
  const [account] = feedAccountsOf(projectId);
  const posts = feed.value?.posts ?? [];
  if (account === undefined || !feedSectionShown(projectId, statusOf(feed.status), posts.length)) return null;
  return (
    <section aria-label="Conversation" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
        <h2 className={sectionTitle}>Conversation</h2>
        <ExternalLink href={`${blueskyProfiles}${account.handle}`} className={linkClass}>
          Follow on Bluesky
        </ExternalLink>
      </div>
      <ul className="flex flex-col">
        {posts.map((post) => (
          <li key={post.url} className="border-t border-border">
            <Post post={post} />
          </li>
        ))}
      </ul>
    </section>
  );
}
