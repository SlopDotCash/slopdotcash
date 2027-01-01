// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { blogViewOf } from "../../../gen/frontend__blog.ts"

export type BlogTarget =
  | { readonly view: "BlogIndex" }
  | { readonly view: "BlogPost"; readonly slug: string }
  | { readonly view: "BlogManage" }
  | { readonly view: "BlogEditor"; readonly id: string | undefined }

export function blogTargetOf(segments: string[]): BlogTarget | undefined {
  const view = blogViewOf(segments)
  const rawName = segments.at(-1) ?? ""
  let name = rawName
  try { name = decodeURIComponent(rawName) } catch { /* keep the raw segment */ }
  switch (view) {
    case "BlogIndex": return { view }
    case "BlogManage": return { view }
    case "BlogPost": return { view, slug: name }
    case "BlogEditor": return { view, id: name === "new" ? undefined : name }
    case "NotBlog": return undefined
    default: {
      const _exhaustive: never = view
      return _exhaustive
    }
  }
}

export function blogTargetKey(target: BlogTarget): string {
  switch (target.view) {
    case "BlogIndex": return "/blog"
    case "BlogManage": return "/blog/manage"
    case "BlogPost": return `/blog/${encodeURIComponent(target.slug)}`
    case "BlogEditor": return `/blog/manage/${encodeURIComponent(target.id ?? "new")}`
    default: {
      const _exhaustive: never = target
      return _exhaustive
    }
  }
}
