// spec/backend/blog.md, "Story: Schedule a post and hear when it is live"; spec/backend/blog.md, "The administrators are emailed once, when a post is first live, and never again"; spec/frontend/blog.md, "Story: Publish and edit posts"; spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"; spec/frontend/blog.md, "An upload sends its parts in order, shows its progress, and one runs at a time"; spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import type { BlogBlock, BlogMedia, BlogPost, BlogPostAction, BlogPostFields, BlogPostStatus, BlogPostSummary } from "@repo/backend/client";
import { Alert, Button, cn, Field, FileField, Input, Progress, Select, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea } from "@repo/ui";
import { ArrowDown, ArrowUp, Bold, Code, Italic, Link2, Plus, Trash2, Upload } from "lucide-react";
import { type MouseEvent, type ReactNode, useRef, useState } from "react";
import { useNow } from "../../app/hooks.ts";
import { LoadFailure, openWithin } from "../admin/parts.tsx";
import { formatPostDate, formatPostMoment } from "./BlogBody.tsx";
import { PostArticle, Unavailable } from "./BlogViews.tsx";
import type { BlogScreen, MediaUse, Publishing } from "./flow.vibe";

const link = "font-medium text-primary underline-offset-4 hover:underline";
const statusLabel: Readonly<Record<BlogPostStatus, string>> = { draft: "Draft", scheduled: "Scheduled", published: "Published", withdrawn: "Withdrawn" };
const mediaAccept = { video: "video/mp4,video/webm", image: "image/png,image/jpeg,image/webp" } as const;

type BlockKind = "paragraph" | "heading2" | "heading3" | "bulleted" | "numbered" | "quote" | "code" | "image" | "video" | "xpost";

const blockKinds: ReadonlyArray<{ readonly kind: BlockKind; readonly label: string }> = [
  { kind: "paragraph", label: "Paragraph" },
  { kind: "heading2", label: "Heading" },
  { kind: "heading3", label: "Subheading" },
  { kind: "bulleted", label: "Bulleted list" },
  { kind: "numbered", label: "Numbered list" },
  { kind: "quote", label: "Quote" },
  { kind: "code", label: "Code" },
  { kind: "image", label: "Image" },
  { kind: "video", label: "Video" },
  { kind: "xpost", label: "X post" },
];

function kindOf(block: BlogBlock): BlockKind {
  switch (block.kind) {
    case "heading":
      return block.level === 2 ? "heading2" : "heading3";
    case "list":
      return block.ordered ? "numbered" : "bulleted";
    default:
      return block.kind;
  }
}

function textOf(block: BlogBlock): string {
  switch (block.kind) {
    case "list":
      return block.items.join("\n");
    case "image":
      return block.caption;
    case "video":
      return block.caption;
    default:
      return block.text;
  }
}

function blockOf(kind: BlockKind, text: string): BlogBlock {
  switch (kind) {
    case "paragraph":
      return { kind: "paragraph", text };
    case "heading2":
      return { kind: "heading", level: 2, text };
    case "heading3":
      return { kind: "heading", level: 3, text };
    case "bulleted":
      return { kind: "list", ordered: false, items: text.split("\n") };
    case "numbered":
      return { kind: "list", ordered: true, items: text.split("\n") };
    case "quote":
      return { kind: "quote", text, cite: "" };
    case "code":
      return { kind: "code", text, language: "" };
    case "image":
      return { kind: "image", mediaId: "", alt: "", caption: text };
    case "video":
      return { kind: "video", mediaId: "", caption: text };
    case "xpost":
      return { kind: "xpost", url: "", author: "", text };
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function withText(block: BlogBlock, text: string): BlogBlock {
  switch (block.kind) {
    case "list":
      return { ...block, items: text.split("\n") };
    case "image":
      return { ...block, caption: text };
    case "video":
      return { ...block, caption: text };
    default:
      return { ...block, text };
  }
}

export function ManageFrame({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-6">{children}</div>;
}

function noticeText({ notice, noticeSent = 0 }: Pick<BlogPostSummary, "notice" | "noticeSent">): string | undefined {
  if (notice === "sent") return `Emailed ${noticeSent}`;
  return notice === "failed" ? "Email failed" : undefined;
}

function PostState({ post }: { post: Pick<BlogPostSummary, "status" | "publishedAt" | "notice" | "noticeSent"> }) {
  const notice = noticeText(post);
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span>{statusLabel[post.status]}</span>
      {post.status === "scheduled" && post.publishedAt !== null ? (
        <time dateTime={post.publishedAt} className="text-sm text-muted-foreground">
          {formatPostMoment(post.publishedAt)}
        </time>
      ) : null}
      {notice === undefined ? null : <span className="text-sm text-muted-foreground">{notice}</span>}
    </span>
  );
}

const lastPublishDate = "9999-12-31T23:59";

function instantOf(local: string): string | null {
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function localInputOf(iso: string): string {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function BlogManageView({ view, onRetry }: { view: BlogScreen; onRetry: () => void }) {
  const posts = view.posts;
  const actions = (
    <Button asChild>
      <a href="/blog/manage/new" onClick={openWithin("/blog/manage/new")}>
        <Plus aria-hidden className="size-4" /> New post
      </a>
    </Button>
  );
  let content: ReactNode;
  if (view.page.read === "ReadFailed") content = <LoadFailure message={view.problem ?? "The posts could not load."} onRetry={onRetry} retryLabel="Try again" />;
  else if (posts === undefined) content = <Skeleton shape="table" label="Loading posts" />;
  else if (posts.length === 0) content = <p className="text-muted-foreground">No posts yet.</p>;
  else
    content = (
      <Table label="Blog posts">
        <TableHeader>
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Last edit</TableHead>
            <TableHead>Links</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {posts.map((post) => (
            <TableRow key={post.id}>
              <TableCell className="font-semibold">{post.title === "" ? "Untitled" : post.title}</TableCell>
              <TableCell>
                <PostState post={post} />
              </TableCell>
              <TableCell>{formatPostDate(post.updatedAt)}</TableCell>
              <TableCell className="flex gap-3">
                <a href={`/blog/manage/${post.id}`} onClick={openWithin(`/blog/manage/${post.id}`)} className={link}>
                  Edit
                </a>
                {post.status === "published" ? (
                  <a href={`/blog/${post.slug}`} onClick={openWithin(`/blog/${post.slug}`)} className={link}>
                    View
                  </a>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <ManageFrame>
      <div className="flex justify-end">{actions}</div>
      {content}
    </ManageFrame>
  );
}

export type EditorProps = {
  view: BlogScreen;
  onSave: (fields: BlogPostFields, publishing: Publishing | undefined) => void;
  onAct: (action: BlogPostAction) => void;
  onUpload: (file: File, use: MediaUse) => Promise<BlogMedia | undefined>;
  onRetry: () => void;
};

interface EditedBlock {
  readonly key: string;
  readonly block: BlogBlock;
}

type Edited = Omit<BlogPostFields, "body"> & { readonly body: ReadonlyArray<EditedBlock> };

function editedBlock(block: BlogBlock): EditedBlock {
  return { key: crypto.randomUUID(), block };
}

const blankBlock: BlogBlock = { kind: "paragraph", text: "" };

function editedOf(post: BlogPost | undefined): Edited {
  const body = post === undefined || post.body.length === 0 ? [blankBlock] : post.body;
  return { slug: post?.slug ?? "", title: post?.title ?? "", summary: post?.summary ?? "", authorName: post?.authorName ?? "Slop", body: body.map(editedBlock), coverMediaId: post?.cover?.id ?? null };
}

function writtenBlock(block: BlogBlock): BlogBlock | undefined {
  switch (block.kind) {
    case "list": {
      const items = block.items.filter((item) => item.trim() !== "");
      return items.length === 0 ? undefined : { ...block, items };
    }
    case "image":
      return block.mediaId === "" && block.alt.trim() === "" && block.caption.trim() === "" ? undefined : block;
    case "video":
      return block.mediaId === "" && block.caption.trim() === "" ? undefined : block;
    case "xpost":
      return block.url.trim() === "" && block.author.trim() === "" && block.text.trim() === "" ? undefined : block;
    case "quote":
      return block.text.trim() === "" && block.cite.trim() === "" ? undefined : block;
    default:
      return block.text.trim() === "" ? undefined : block;
  }
}

function fieldsOf(edited: Edited): BlogPostFields {
  return { ...edited, body: edited.body.flatMap(({ block }) => writtenBlock(block) ?? []) };
}

function withMedia(block: BlogBlock, kind: "image" | "video", mediaId: string): BlogBlock {
  return block.kind === kind ? { ...block, mediaId } : block;
}

function MediaButton({ label, accept, disabled, onFile }: { label: string; accept: string; disabled: boolean; onFile: (file: File) => void }) {
  return (
    <FileField
      aria-label={label}
      chooseLabel={label}
      icon={<Upload aria-hidden className="size-4" />}
      accept={accept}
      disabled={disabled}
      onFiles={([file]) => {
        if (file !== undefined) onFile(file);
      }}
    />
  );
}

function wrapSelection(element: HTMLTextAreaElement, before: string, after: string): string {
  const { selectionStart: start, selectionEnd: end, value } = element;
  const chosen = value.slice(start, end);
  return `${value.slice(0, start)}${before}${chosen === "" ? "text" : chosen}${after}${value.slice(end)}`;
}

export function BlogEditor({ view, onSave, onAct, onUpload, onRetry }: EditorProps) {
  const post = view.post;
  const [fields, setFields] = useState<Edited>(() => editedOf(post));
  const [cover, setCover] = useState<BlogMedia | null>(post?.cover ?? null);
  const [publishDate, setPublishDate] = useState(() => (post?.status === "scheduled" && post.publishedAt !== null ? localInputOf(post.publishedAt) : ""));
  const now = useNow();
  const focusedRef = useRef<{ key: string; element: HTMLTextAreaElement } | undefined>(undefined);
  const page = view.page;
  const busy = page.writing || page.uploading;
  const canUpload = post !== undefined && !busy;
  if (page.read === "ReadMissing") return <p role="alert">{view.problem ?? "This post does not exist."}</p>;
  if (page.read === "ReadFailed") return <Unavailable what="The post" onRetry={onRetry} />;
  if (page.read === "ReadLoading" && post === undefined) return <Skeleton shape="form" label="Loading post" />;

  const set = (change: Partial<Omit<Edited, "body">>) => setFields((current) => ({ ...current, ...change }));
  const setBody = (change: (body: ReadonlyArray<EditedBlock>) => ReadonlyArray<EditedBlock>) => setFields((current) => ({ ...current, body: change(current.body) }));
  const editBlock = (key: string, change: (block: BlogBlock) => BlogBlock) => setBody((body) => body.map((each) => (each.key === key ? { key, block: change(each.block) } : each)));
  const putBlock = (key: string, block: BlogBlock) => editBlock(key, () => block);
  const move = (index: number, by: number) =>
    setBody((current) => {
      const target = index + by;
      if (target < 0 || target >= current.length) return current;
      const body = [...current];
      const [moved] = body.splice(index, 1);
      if (moved !== undefined) body.splice(target, 0, moved);
      return body;
    });
  const format = (before: string, after: string) => {
    const at = focusedRef.current;
    if (at === undefined) return;
    const text = wrapSelection(at.element, before, after);
    editBlock(at.key, (block) => withText(block, text));
  };
  const upload = (file: File, use: MediaUse, then: (media: BlogMedia) => void) => {
    void onUpload(file, use).then((media) => {
      if (media !== undefined) then(media);
    });
  };
  const publish = (event: MouseEvent<HTMLButtonElement>, date: string) => {
    if (event.currentTarget.form?.reportValidity() === false) return;
    onSave(fieldsOf(fields), { publishAt: instantOf(date) });
  };
  const status = post?.status ?? "draft";
  const scheduled = status === "scheduled";
  const published = scheduled || status === "published";
  const wasLive = post !== undefined && post.publishedAt !== null && !scheduled;
  const storedDate = scheduled && post?.publishedAt != null ? localInputOf(post.publishedAt) : "";
  const update = () => {
    if (scheduled && publishDate === "") setPublishDate(storedDate);
    onSave(fieldsOf(fields), scheduled && publishDate !== "" && publishDate !== storedDate ? { publishAt: instantOf(publishDate) } : undefined);
  };
  const unscheduled = publishDate === "" ? "Leave empty to publish now. Your local time." : "Not scheduled until you press Schedule. Your local time.";
  const dateHint = scheduled ? "Your local time." : unscheduled;
  const preview: BlogPost = {
    id: post?.id ?? "",
    slug: fields.slug,
    title: fields.title,
    summary: fields.summary,
    authorName: fields.authorName,
    body: fieldsOf(fields).body.filter((block) => !("mediaId" in block) || block.mediaId !== ""),
    status,
    everPublished: post?.everPublished ?? false,
    revision: post?.revision ?? 0,
    publishedAt: wasLive ? post.publishedAt : instantOf(publishDate),
    updatedAt: post?.updatedAt ?? new Date(now).toISOString(),
    cover,
    video: post?.video ?? null,
  };

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
      <a href="/blog/manage" onClick={openWithin("/blog/manage")} className={cn(link, "justify-self-start xl:col-span-2")}>
        All posts
      </a>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          update();
        }}
      >
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
          Status: <PostState post={post ?? { status, publishedAt: null }} />
        </p>
        <Field label="Title">
          <Input value={fields.title} maxLength={160} disabled={page.writing} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field label="Slug" hint={post?.everPublished === true ? "Fixed once published." : "3 to 80 lowercase letters, digits and hyphens."}>
          <Input value={fields.slug} maxLength={80} disabled={page.writing || post?.everPublished === true} spellCheck={false} autoCapitalize="none" onChange={(event) => set({ slug: event.target.value })} />
        </Field>
        <Field label="Summary" hint="At most 300 characters.">
          <Textarea value={fields.summary} maxLength={300} rows={3} disabled={page.writing} onChange={(event) => set({ summary: event.target.value })} />
        </Field>
        <Field label="Author name">
          <Input value={fields.authorName} maxLength={80} disabled={page.writing} onChange={(event) => set({ authorName: event.target.value })} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <MediaButton label="Upload cover" accept={mediaAccept.image} disabled={!canUpload} onFile={(file) => upload(file, "cover", (media) => { setCover(media); set({ coverMediaId: media.id }); })} />
          {cover === null ? null : (
            <Button variant="ghost" size="sm" disabled={page.writing} onClick={() => { setCover(null); set({ coverMediaId: null }); }}>
              Remove cover
            </Button>
          )}
          <MediaButton label="Upload video" accept={mediaAccept.video} disabled={!canUpload} onFile={(file) => upload(file, "video", () => undefined)} />
          {post?.video == null ? null : (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => onAct("detachVideo")}>
              Remove video
            </Button>
          )}
          {post === undefined ? <span className="text-sm text-muted-foreground">Save the draft to upload media.</span> : null}
        </div>
        {page.uploading ? (
          <div className="flex flex-col gap-2" role="status">
            <span className="text-sm">
              Uploading {page.sentParts} of {page.totalParts} parts
            </span>
            <Progress value={page.sentParts} max={page.totalParts} />
          </div>
        ) : null}
        <div role="toolbar" aria-label="Formatting" className="flex gap-1 rounded-lg border border-border p-1">
          <Button variant="ghost" size="sm" aria-label="Bold" disabled={page.writing} onMouseDown={(event) => event.preventDefault()} onClick={() => format("**", "**")}>
            <Bold aria-hidden className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Italic" disabled={page.writing} onMouseDown={(event) => event.preventDefault()} onClick={() => format("*", "*")}>
            <Italic aria-hidden className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Code" disabled={page.writing} onMouseDown={(event) => event.preventDefault()} onClick={() => format("`", "`")}>
            <Code aria-hidden className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Link" disabled={page.writing} onMouseDown={(event) => event.preventDefault()} onClick={() => format("[", "](https://)")}>
            <Link2 aria-hidden className="size-4" />
          </Button>
        </div>
        <ol className="flex flex-col gap-4">
          {fields.body.map(({ key, block }, index) => (
            <li key={key} className="flex flex-col gap-2 rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Select aria-label={`Block ${index + 1} kind`} value={kindOf(block)} disabled={page.writing} onChange={(event) => putBlock(key, blockOf(event.target.value as BlockKind, textOf(block)))}>
                  {blockKinds.map((each) => (
                    <option key={each.kind} value={each.kind}>
                      {each.label}
                    </option>
                  ))}
                </Select>
                <Button variant="ghost" size="sm" aria-label="Move up" disabled={page.writing || index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Move down" disabled={page.writing || index === fields.body.length - 1} onClick={() => move(index, 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Remove" disabled={page.writing || fields.body.length === 1} onClick={() => setBody((body) => body.filter((each) => each.key !== key))}>
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              </div>
              {block.kind === "image" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <MediaButton label="Upload image" accept={mediaAccept.image} disabled={!canUpload} onFile={(file) => upload(file, "image", (media) => editBlock(key, (edited) => withMedia(edited, "image", media.id)))} />
                  <Input aria-label="Alt text" placeholder="Alt text" value={block.alt} disabled={page.writing} onChange={(event) => putBlock(key, { ...block, alt: event.target.value })} />
                </div>
              ) : null}
              {block.kind === "video" ? (
                <MediaButton label="Upload clip" accept={mediaAccept.video} disabled={!canUpload} onFile={(file) => upload(file, "clip", (media) => editBlock(key, (edited) => withMedia(edited, "video", media.id)))} />
              ) : null}
              {block.kind === "xpost" ? (
                <div className="flex flex-col gap-2">
                  <Input aria-label="Post URL" placeholder="https://x.com/…/status/…" value={block.url} disabled={page.writing} onChange={(event) => putBlock(key, { ...block, url: event.target.value })} />
                  <Input aria-label="Author" placeholder="@handle" value={block.author} disabled={page.writing} onChange={(event) => putBlock(key, { ...block, author: event.target.value })} />
                </div>
              ) : null}
              {block.kind === "quote" ? <Input aria-label="Source" placeholder="Source" value={block.cite} disabled={page.writing} onChange={(event) => putBlock(key, { ...block, cite: event.target.value })} /> : null}
              {block.kind === "code" ? <Input aria-label="Language" placeholder="Language" value={block.language} disabled={page.writing} onChange={(event) => putBlock(key, { ...block, language: event.target.value })} /> : null}
              <Textarea
                aria-label={`Block ${index + 1} text`}
                rows={block.kind === "code" || block.kind === "list" ? 6 : 3}
                value={textOf(block)}
                disabled={page.writing}
                className={block.kind === "code" ? "font-mono" : undefined}
                onFocus={(event) => {
                  focusedRef.current = { key, element: event.currentTarget };
                }}
                onChange={(event) => putBlock(key, withText(block, event.target.value))}
              />
            </li>
          ))}
        </ol>
        <Button variant="outline" disabled={page.writing} onClick={() => setBody((body) => [...body, editedBlock(blankBlock)])}>
          <Plus aria-hidden className="size-4" /> Add block
        </Button>
        {wasLive ? null : (
          <Field label="Publish date" hint={dateHint}>
            <Input type="datetime-local" max={lastPublishDate} value={publishDate} disabled={page.writing} onChange={(event) => setPublishDate(event.target.value)} />
          </Field>
        )}
        {view.problem === undefined ? null : <Alert variant="destructive">{view.problem}</Alert>}
        {view.done === undefined ? null : <Alert variant="ok">{view.done}</Alert>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant={published ? "primary" : "outline"} loading={page.writing} disabled={busy}>
            {published ? "Update" : "Save draft"}
          </Button>
          {scheduled ? (
            <>
              <Button variant="outline" disabled={busy || publishDate === ""} onClick={(event) => publish(event, publishDate)}>
                Change date
              </Button>
              <Button variant="outline" disabled={busy} onClick={(event) => publish(event, "")}>
                Publish now
              </Button>
            </>
          ) : null}
          {published ? (
            <Button variant="outline" disabled={busy} onClick={() => onAct("withdraw")}>
              Withdraw
            </Button>
          ) : (
            <Button disabled={busy} onClick={(event) => publish(event, wasLive ? "" : publishDate)}>
              {wasLive || publishDate === "" ? "Publish" : "Schedule"}
            </Button>
          )}
        </div>
      </form>
      <section aria-label="Preview" className="rounded-xl border border-dashed border-border p-4">
        <p className="mb-4 text-xs font-semibold tracking-caps text-muted-foreground uppercase">Preview</p>
        <PostArticle post={preview} />
      </section>
    </div>
  );
}
