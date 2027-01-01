// spec/frontend/projectFeed.md, "The feed section shows only for a listed project whose read succeeded with a post, and a project off the list is never asked for"; spec/frontend/projectFeed.md, "Sign-in is offered only while replying is on and the visitor is signed out, and an off feature leaves the section as before"; spec/frontend/projectFeed.md, "A reply can be sent only with one to three hundred graphemes and at most three thousand bytes, and not while one is sending"; spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { blueskyOutcomeParameter, blueskyReturnFragment } from "@repo/backend/client";
import { Button, buttonVariants, Card, cn, ExternalLink, Field, Input, sectionTitle, Textarea } from "@repo/ui";
import { LogIn, MessageCircle, MessagesSquare } from "lucide-react";
import { type FormEvent, useState } from "react";
import { replyGraphemeLimit } from "../../../gen/backend__blueskyReply.ts";
import { feedAccountsOf } from "../../../gen/backend__projectFeed.ts";
import { type BlueskyReturn, type BlueskyVisitor, type FeedStatus, feedSectionShown, repliesShown, replyFormShown, replySendable, returnNoticeShown, signInOffered } from "../../../gen/frontend__projectFeed.ts";
import type { ReadStatus } from "../../../gen/frontend__requests.ts";
import { run, useMounted } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type BlueskyAccount, type BlueskyVisit, blueskyProfiles, type FeedPost, type FeedReply, type ProjectFeedAnswer, readBlueskyVisit, replyMessages, replyToFeedPost, signOutOfBluesky, startBlueskySignIn } from "../../reads/projectFeed.vibe";
import type { Shown } from "../home/listing.ts";
import { writeQuery } from "../points/query.ts";
import { blueskyReturnOf, replyLength } from "./blueskyReply.ts";
import { formatDate } from "./summary.ts";

export type ProjectFeedProps = {
  runtime: PageRuntime;
  projectId: string;
  feed: Shown<ProjectFeedAnswer>;
};

const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";

const returnNotices: Readonly<Record<BlueskyReturn, string>> = {
  NoReturn: "",
  ReturnConnected: "",
  ReturnCancelled: "Sign-in was cancelled.",
  ReturnUnsupported: "Replying here does not work with that account's server. Use Reply on Bluesky instead.",
  ReturnFailed: "Sign-in did not finish. Try again or use Reply on Bluesky.",
};

const unread: BlueskyVisit = { visitor: "VisitorOff", account: undefined, draft: undefined };

type JustPosted = { readonly url: string; readonly reply: FeedReply };

type Replying = {
  runtime: PageRuntime;
  projectId: string;
  visitor: BlueskyVisitor;
  account: BlueskyAccount | undefined;
  draft: string;
  handle: string;
  onSignedOut: () => void;
};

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

function ReplyForm({ posted, account, text, sending, problem, onText, onSend }: { posted: string; account: BlueskyAccount; text: string; sending: boolean; problem: string; onText: (text: string) => void; onSend: () => void }) {
  const length = replyLength(text);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (replySendable(length.graphemes, length.bytes, sending)) onSend();
  };
  return (
    <form className="flex flex-col items-start gap-3" onSubmit={submit}>
      <Field label={`Your reply to the post of ${posted}`} className="w-full" hint={`${length.graphemes} / ${replyGraphemeLimit}`} error={problem === "" ? undefined : problem}>
        <Textarea value={text} disabled={sending} invalid={problem !== ""} onChange={(event) => onText(event.target.value)} />
      </Field>
      <Button type="submit" loading={sending} disabled={!replySendable(length.graphemes, length.bytes, sending)} className="max-w-full break-all">
        Reply as @{account.handle}
      </Button>
    </form>
  );
}

function Post({ post, handle, replying }: { post: FeedPost; handle: string; replying: Replying }) {
  const posted = formatDate(post.postedAt);
  const { runtime, projectId, visitor, account, onSignedOut } = replying;
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? replying.draft;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [justPosted, setJustPosted] = useState<ReadonlyArray<JustPosted>>([]);
  const shownKeys = new Set(post.replies.map((reply) => reply.key));
  const fresh = justPosted.filter((sent) => !shownKeys.has(sent.reply.key));
  const signIn = () => {
    setBusy(true);
    setProblem("");
    void run(runtime, startBlueskySignIn(projectId, replying.handle, { postUrl: post.url, text }), replyMessages.startFailed).then((done) => {
      if (done.ok) return location.assign(done.value);
      setBusy(false);
      setProblem(done.message);
    });
  };
  const send = () => {
    setBusy(true);
    setProblem("");
    void run(runtime, replyToFeedPost(projectId, post.url, text), replyMessages.failed).then((done) => {
      setBusy(false);
      if (!done.ok) return setProblem(done.message);
      const outcome = done.value;
      if (outcome.kind === "posted") {
        setTyped("");
        setJustPosted((before) => [...before, { url: outcome.url, reply: outcome.reply }]);
      } else if (outcome.kind === "signedOut") {
        setProblem(replyMessages.signedOut);
        onSignedOut();
      } else setProblem(outcome.message);
    });
  };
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
        {repliesShown(post.replies.length + fresh.length) ? (
          <ul aria-label="Replies" className="flex flex-col gap-3 border-l-2 border-primary pl-4">
            {post.replies.map((reply) => (
              <li key={reply.key} className="flex flex-col gap-1 break-words">
                <span className={reply.byProject ? "text-sm font-semibold text-foreground" : "text-sm text-muted-foreground"}>@{reply.handle}</span>
                <span className="text-foreground">{reply.text}</span>
              </li>
            ))}
            {fresh.map((sent) => (
              <li key={sent.reply.key} className="flex flex-col gap-1 break-words">
                <span className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
                  <span className="break-all">@{sent.reply.handle}</span>
                  <span aria-hidden="true">·</span>
                  <ExternalLink href={sent.url} className={linkClass}>
                    Just posted
                  </ExternalLink>
                </span>
                <span className="whitespace-pre-line text-foreground">{sent.reply.text}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p aria-live="polite" className="text-sm text-muted-foreground empty:hidden">
          {fresh.length > 0 ? "Your reply is on Bluesky. It appears here for everyone within a few minutes." : ""}
        </p>
        {replyFormShown(visitor) && account !== undefined ? <ReplyForm posted={posted} account={account} text={text} sending={busy} problem={problem} onText={setTyped} onSend={send} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border pt-4">
          <span className="text-sm text-muted-foreground">{replyCount(post.replies.length + fresh.length)}</span>
          <div className="flex flex-wrap items-center gap-3">
            {signInOffered(visitor) ? (
              <Button type="button" variant="secondary" size="sm" loading={busy} disabled={busy} onClick={signIn}>
                <LogIn aria-hidden="true" />
                Sign in with Bluesky to reply here
              </Button>
            ) : null}
            <ExternalLink href={post.url} label={`Reply on Bluesky to the post of ${posted}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
              <MessageCircle aria-hidden="true" />
              Reply on Bluesky
            </ExternalLink>
          </div>
        </div>
        {signInOffered(visitor) && problem !== "" ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
      </article>
    </Card>
  );
}

function Conversation({ runtime, projectId, handle, posts }: { runtime: PageRuntime; projectId: string; handle: string; posts: ReadonlyArray<FeedPost> }) {
  const [back] = useState(() => {
    const returned = blueskyReturnOf(location.search);
    if (returned !== "NoReturn") writeQuery({ [blueskyOutcomeParameter]: "" }, false);
    return returned;
  });
  const read = useMounted(runtime, () => readBlueskyVisit(back));
  const visit = read.status === "done" ? read.value : unread;
  const [ended, setEnded] = useState(false);
  const [notice, setNotice] = useState(() => (returnNoticeShown(back) ? returnNotices[back] : ""));
  const [typedHandle, setTypedHandle] = useState("");
  const visitor: BlueskyVisitor = ended && visit.visitor === "VisitorSignedIn" ? "VisitorSignedOut" : visit.visitor;
  const signOut = () => {
    setNotice("");
    void run(runtime, signOutOfBluesky(), replyMessages.signOutFailed).then((done) => {
      if (done.ok) setEnded(true);
      else setNotice(done.message);
    });
  };
  return (
    <section id={blueskyReturnFragment} aria-label="Conversation" className="flex scroll-mt-24 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-2">
          <h2 className={cn(sectionTitle, "flex items-center gap-3")}>
            <MessagesSquare aria-hidden="true" className="size-6 shrink-0 text-primary" />
            Conversation
          </h2>
          <p className="text-sm text-muted-foreground">
            Posts from <span className="break-all">@{handle}</span> on Bluesky. Reply there and your reply shows here.
          </p>
          {replyFormShown(visitor) && visit.account !== undefined ? (
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <span>
                Signed in to Bluesky as <span className="font-semibold break-all text-foreground">@{visit.account.handle}</span>
              </span>
              <span aria-hidden="true">·</span>
              <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={signOut}>
                Sign out
              </Button>
            </p>
          ) : null}
          <p aria-live="polite" className="text-sm text-foreground empty:hidden">
            {notice}
          </p>
          {signInOffered(visitor) ? (
            <Field label="Your handle, to reply here" className="w-full max-w-md" hint="Your handle on Bluesky or another atproto server, such as alice.bsky.social">
              <Input value={typedHandle} autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(event) => setTypedHandle(event.target.value)} />
            </Field>
          ) : null}
        </div>
        <ExternalLink href={`${blueskyProfiles}${handle}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
          Follow on Bluesky
        </ExternalLink>
      </div>
      <ul className="flex flex-col gap-4">
        {posts.map((post) => (
          <li key={post.url}>
            <Post post={post} handle={handle} replying={{ runtime, projectId, visitor, account: visit.account, draft: visit.draft?.postUrl === post.url ? visit.draft.text : "", handle: typedHandle, onSignedOut: () => setEnded(true) }} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProjectFeed({ runtime, projectId, feed }: ProjectFeedProps) {
  const [account] = feedAccountsOf(projectId);
  const posts = feed.value?.posts ?? [];
  if (account === undefined || !feedSectionShown(projectId, statusOf(feed.status), posts.length)) return null;
  return <Conversation runtime={runtime} projectId={projectId} handle={account.handle} posts={posts} />;
}
