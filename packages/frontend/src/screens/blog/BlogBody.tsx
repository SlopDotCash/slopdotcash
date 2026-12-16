// spec/frontend/blog.md, "Story: Read the blog"; spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { type BlogBlock, type BlogMedia, type BlogPost, blogMediaUrl, shareCarriesText } from "@repo/backend/client";
import { ExternalLink } from "@repo/ui";
import { Fragment, type ReactNode } from "react";
import { SITE_ORIGIN } from "../../platform/site.ts";

const inline = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/gu;
const link = "font-medium text-primary underline underline-offset-4";

export function postUrlOf(slug: string): string {
  return `${SITE_ORIGIN}/blog/${slug}`;
}

export function shareHrefOf(post: Pick<BlogPost, "slug" | "title" | "video">): string {
  const url = postUrlOf(post.slug);
  const params = new URLSearchParams(shareCarriesText(post.video !== null) ? { text: post.title, url } : { url });
  return `https://x.com/intent/post?${params.toString()}`;
}

function postDate(iso: string | null): Date | undefined {
  if (iso === null) return undefined;
  const day = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/u.exec(iso);
  if (day !== null) {
    const year = Number(day[1]);
    const month = Number(day[2]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    if (days === undefined || Number(day[3]) < 1 || Number(day[3]) > days) return undefined;
  }
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function formatPostDate(iso: string | null): string {
  const date = postDate(iso);
  return date === undefined ? "" : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function formatPostMoment(iso: string | null): string {
  const date = postDate(iso);
  return date === undefined ? "" : date.toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
}

export function Inline({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(inline)) {
    const at = match.index;
    if (at > last) parts.push(text.slice(last, at));
    const [, bold, italic, code, label, href] = match;
    if (bold !== undefined) parts.push(<strong key={at}>{bold}</strong>);
    else if (italic !== undefined) parts.push(<em key={at}>{italic}</em>);
    else if (code !== undefined) parts.push(<code key={at} className="rounded bg-muted px-1 py-0.5 font-mono text-sm">{code}</code>);
    else if (label !== undefined && href !== undefined)
      parts.push(
        <ExternalLink key={at} href={href} className={link}>
          {label}
        </ExternalLink>,
      );
    last = at + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function VideoPlayer({ media, poster, label }: { media: Pick<BlogMedia, "url" | "width" | "height">; poster?: string; label: string }) {
  return (
    <video
      controls
      playsInline
      preload="metadata"
      aria-label={label}
      src={media.url}
      poster={poster}
      width={media.width > 0 ? media.width : undefined}
      height={media.height > 0 ? media.height : undefined}
      className="aspect-video h-auto w-full rounded-xl border border-border bg-muted"
    />
  );
}

function keyed<T>(values: ReadonlyArray<T>, name: (value: T) => string) {
  const seen = new Map<string, number>();
  return values.map((value) => {
    const base = name(value);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { key: `${count}:${base}`, value };
  });
}

function Block({ block }: { block: BlogBlock }) {
  switch (block.kind) {
    case "paragraph":
      return (
        <p className="leading-body">
          <Inline text={block.text} />
        </p>
      );
    case "heading":
      return block.level === 2 ? (
        <h2 className="mt-4 text-2xl font-extrabold tracking-amount text-foreground">
          <Inline text={block.text} />
        </h2>
      ) : (
        <h3 className="mt-2 text-xl font-bold text-foreground">
          <Inline text={block.text} />
        </h3>
      );
    case "list": {
      const items = keyed(block.items, (item) => item).map(({ key, value }) => (
        <li key={key}>
          <Inline text={value} />
        </li>
      ));
      return block.ordered ? <ol className="ml-6 list-decimal space-y-1">{items}</ol> : <ul className="ml-6 list-disc space-y-1">{items}</ul>;
    }
    case "quote":
      return (
        <blockquote className="border-l-4 border-primary pl-4 text-muted-foreground italic">
          <p>
            <Inline text={block.text} />
          </p>
          {block.cite === "" ? null : <footer className="mt-1 text-sm not-italic">— {block.cite}</footer>}
        </blockquote>
      );
    case "code":
      return (
        <pre className="overflow-x-auto rounded-xl border border-border bg-muted p-4 font-mono text-sm" data-language={block.language === "" ? undefined : block.language}>
          <code>{block.text}</code>
        </pre>
      );
    case "image":
      return (
        <figure className="flex flex-col gap-2">
          <img src={blogMediaUrl(block.mediaId)} alt={block.alt} loading="lazy" className="h-auto w-full rounded-xl border border-border" />
          {block.caption === "" ? null : <figcaption className="text-sm text-muted-foreground">{block.caption}</figcaption>}
        </figure>
      );
    case "video":
      return (
        <figure className="flex flex-col gap-2">
          <VideoPlayer media={{ url: blogMediaUrl(block.mediaId), width: 0, height: 0 }} label={block.caption === "" ? "Video" : block.caption} />
          {block.caption === "" ? null : <figcaption className="text-sm text-muted-foreground">{block.caption}</figcaption>}
        </figure>
      );
    case "xpost":
      return (
        <blockquote className="flex flex-col gap-2 rounded-xl border border-border p-4">
          <p className="font-semibold text-foreground">{block.author}</p>
          <p className="leading-body whitespace-pre-line">{block.text}</p>
          <ExternalLink href={block.url} className={link}>
            View on X
          </ExternalLink>
        </blockquote>
      );
    default: {
      const _exhaustive: never = block;
      return _exhaustive;
    }
  }
}

export function BlogBody({ body }: { body: ReadonlyArray<BlogBlock> }) {
  return (
    <div className="flex flex-col gap-5 text-foreground">
      {keyed(body, (block) => JSON.stringify(block)).map(({ key, value }) => (
        <Fragment key={key}>
          <Block block={value} />
        </Fragment>
      ))}
    </div>
  );
}
