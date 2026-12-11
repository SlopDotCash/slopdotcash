// spec/frontend/blog.md, "Story: Publish and edit posts"; spec/frontend/blog.md, "One save is in flight at a time, a success reloads the post and a refusal keeps the form"; spec/frontend/blog.md, "An upload sends its parts in order, shows its progress, and one runs at a time"; spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import type { BlogBlock, BlogMedia, BlogPost, BlogPostAction, BlogPostFields, BlogPostStatus } from "@repo/backend/client";
import { Alert, Button, Field, FileField, Input, Progress, Select, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea } from "@repo/ui";
import { ArrowDown, ArrowUp, Bold, Code, Italic, Link2, Plus, Trash2, Upload } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { openWithin } from "../admin/parts.tsx";
import { formatPostDate } from "./BlogBody.tsx";
import { PostArticle, Unavailable } from "./BlogViews.tsx";
import type { BlogScreen, MediaUse } from "./flow.vibe";

const link = "font-medium text-primary underline-offset-4 hover:underline";
const statusLabel: Readonly<Record<BlogPostStatus, string>> = { draft: "Draft", published: "Published", withdrawn: "Withdrawn" };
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
  if (view.page.read === "ReadFailed") content = view.problem === undefined ? <Unavailable what="The posts" onRetry={onRetry} /> : <Alert variant="destructive">{view.problem}</Alert>;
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
              <TableCell>{statusLabel[post.status]}</TableCell>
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
  onSave: (fields: BlogPostFields, then: BlogPostAction | undefined) => void;
  onAct: (action: BlogPostAction) => void;
  onUpload: (file: File, use: MediaUse) => Promise<BlogMedia | undefined>;
  onRetry: () => void;
};

const emptyFields: BlogPostFields = { slug: "", title: "", summary: "", authorName: "Slop", body: [{ kind: "paragraph", text: "" }], coverMediaId: null };

function fieldsOf(post: BlogPost | undefined): BlogPostFields {
  if (post === undefined) return emptyFields;
  return { slug: post.slug, title: post.title, summary: post.summary, authorName: post.authorName, body: post.body, coverMediaId: post.cover?.id ?? null };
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
  const [fields, setFields] = useState<BlogPostFields>(() => fieldsOf(post));
  const [cover, setCover] = useState<BlogMedia | null>(post?.cover ?? null);
  const focusedRef = useRef<{ index: number; element: HTMLTextAreaElement } | undefined>(undefined);
  const page = view.page;
  const busy = page.writing || page.uploading;
  const canUpload = post !== undefined && !busy;
  if (page.read === "ReadMissing") return <p role="alert">{view.problem ?? "This post does not exist."}</p>;
  if (page.read === "ReadFailed") return <Unavailable what="The post" onRetry={onRetry} />;
  if (page.read === "ReadLoading" && post === undefined) return <Skeleton shape="form" label="Loading post" />;

  const set = (change: Partial<BlogPostFields>) => setFields((current) => ({ ...current, ...change }));
  const setBlock = (index: number, block: BlogBlock) => set({ body: fields.body.map((each, at) => (at === index ? block : each)) });
  const move = (index: number, by: number) => {
    const target = index + by;
    if (target < 0 || target >= fields.body.length) return;
    const body = [...fields.body];
    const [moved] = body.splice(index, 1);
    if (moved !== undefined) body.splice(target, 0, moved);
    set({ body });
  };
  const format = (before: string, after: string) => {
    const at = focusedRef.current;
    const block = at === undefined ? undefined : fields.body[at.index];
    if (at === undefined || block === undefined) return;
    setBlock(at.index, withText(block, wrapSelection(at.element, before, after)));
  };
  const upload = (file: File, use: MediaUse, then: (media: BlogMedia) => void) => {
    void onUpload(file, use).then((media) => {
      if (media !== undefined) then(media);
    });
  };
  const status = post?.status ?? "draft";
  const preview: BlogPost = {
    id: post?.id ?? "",
    slug: fields.slug,
    title: fields.title,
    summary: fields.summary,
    authorName: fields.authorName,
    body: fields.body,
    status,
    everPublished: post?.everPublished ?? false,
    revision: post?.revision ?? 0,
    publishedAt: post?.publishedAt ?? null,
    updatedAt: post?.updatedAt ?? new Date(0).toISOString(),
    cover,
    video: post?.video ?? null,
  };

  return (
    <div className="grid gap-8 xl:grid-cols-2">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(fields, undefined);
        }}
      >
        <p className="text-sm text-muted-foreground">Status: {statusLabel[status]}</p>
        <Field label="Title">
          <Input value={fields.title} maxLength={200} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field label="Slug" hint={post?.everPublished === true ? "Fixed once published." : "3 to 80 lowercase letters, digits and hyphens."}>
          <Input value={fields.slug} maxLength={80} disabled={post?.everPublished === true} spellCheck={false} autoCapitalize="none" onChange={(event) => set({ slug: event.target.value })} />
        </Field>
        <Field label="Summary" hint="At most 300 characters.">
          <Textarea value={fields.summary} maxLength={300} rows={3} onChange={(event) => set({ summary: event.target.value })} />
        </Field>
        <Field label="Author name">
          <Input value={fields.authorName} maxLength={80} onChange={(event) => set({ authorName: event.target.value })} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <MediaButton label="Upload cover" accept={mediaAccept.image} disabled={!canUpload} onFile={(file) => upload(file, "cover", (media) => { setCover(media); set({ coverMediaId: media.id }); })} />
          {cover === null ? null : (
            <Button variant="ghost" size="sm" onClick={() => { setCover(null); set({ coverMediaId: null }); }}>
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
          <Button variant="ghost" size="sm" aria-label="Bold" onMouseDown={(event) => event.preventDefault()} onClick={() => format("**", "**")}>
            <Bold aria-hidden className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Italic" onMouseDown={(event) => event.preventDefault()} onClick={() => format("*", "*")}>
            <Italic aria-hidden className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Code" onMouseDown={(event) => event.preventDefault()} onClick={() => format("`", "`")}>
            <Code aria-hidden className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Link" onMouseDown={(event) => event.preventDefault()} onClick={() => format("[", "](https://)")}>
            <Link2 aria-hidden className="size-4" />
          </Button>
        </div>
        <ol className="flex flex-col gap-4">
          {fields.body.map((block, index) => (
            <li key={index} className="flex flex-col gap-2 rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Select aria-label={`Block ${index + 1} kind`} value={kindOf(block)} onChange={(event) => setBlock(index, blockOf(event.target.value as BlockKind, textOf(block)))}>
                  {blockKinds.map((each) => (
                    <option key={each.kind} value={each.kind}>
                      {each.label}
                    </option>
                  ))}
                </Select>
                <Button variant="ghost" size="sm" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Move down" disabled={index === fields.body.length - 1} onClick={() => move(index, 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Remove" disabled={fields.body.length === 1} onClick={() => set({ body: fields.body.filter((_, at) => at !== index) })}>
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              </div>
              {block.kind === "image" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <MediaButton label="Upload image" accept={mediaAccept.image} disabled={!canUpload} onFile={(file) => upload(file, "image", (media) => setBlock(index, { ...block, mediaId: media.id }))} />
                  <Input aria-label="Alt text" placeholder="Alt text" value={block.alt} onChange={(event) => setBlock(index, { ...block, alt: event.target.value })} />
                </div>
              ) : null}
              {block.kind === "video" ? (
                <MediaButton label="Upload clip" accept={mediaAccept.video} disabled={!canUpload} onFile={(file) => upload(file, "clip", (media) => setBlock(index, { ...block, mediaId: media.id }))} />
              ) : null}
              {block.kind === "xpost" ? (
                <div className="flex flex-col gap-2">
                  <Input aria-label="Post URL" placeholder="https://x.com/…/status/…" value={block.url} onChange={(event) => setBlock(index, { ...block, url: event.target.value })} />
                  <Input aria-label="Author" placeholder="@handle" value={block.author} onChange={(event) => setBlock(index, { ...block, author: event.target.value })} />
                </div>
              ) : null}
              {block.kind === "quote" ? <Input aria-label="Source" placeholder="Source" value={block.cite} onChange={(event) => setBlock(index, { ...block, cite: event.target.value })} /> : null}
              {block.kind === "code" ? <Input aria-label="Language" placeholder="Language" value={block.language} onChange={(event) => setBlock(index, { ...block, language: event.target.value })} /> : null}
              <Textarea
                aria-label={`Block ${index + 1} text`}
                rows={block.kind === "code" || block.kind === "list" ? 6 : 3}
                value={textOf(block)}
                className={block.kind === "code" ? "font-mono" : undefined}
                onFocus={(event) => {
                  focusedRef.current = { index, element: event.currentTarget };
                }}
                onChange={(event) => setBlock(index, withText(block, event.target.value))}
              />
            </li>
          ))}
        </ol>
        <Button variant="outline" onClick={() => set({ body: [...fields.body, { kind: "paragraph", text: "" }] })}>
          <Plus aria-hidden className="size-4" /> Add block
        </Button>
        {view.problem === undefined ? null : <Alert variant="destructive">{view.problem}</Alert>}
        {view.done === undefined ? null : <Alert variant="ok">{view.done}</Alert>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant={status === "published" ? "primary" : "outline"} loading={page.writing} disabled={busy}>
            {status === "published" ? "Update" : "Save draft"}
          </Button>
          {status === "published" ? (
            <Button variant="outline" disabled={busy} onClick={() => onAct("withdraw")}>
              Withdraw
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => onSave(fields, "publish")}>
              Publish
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
