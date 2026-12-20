// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { blogViewOf } from "../../../gen/frontend__blog.ts"

export type BlogTarget =
  | { readonly view: "BlogIndex" }
  | { readonly view: "BlogPost"; readonly slug: string }
  | { readonly view: "BlogManage" }
  | { readonly view: "BlogEditor"; readonly id: string | undefined }

export function blogTargetOf(segments: string[]): BlogTarget | undefined {
  const recorded = segments.map((segment) => segment.trim()).filter((segment) => segment !== "")
  const view = blogViewOf(recorded)
  const name = recorded.at(-1) ?? ""
  switch (view) {
    case "BlogIndex": return { view }
    case "BlogManage": return { view }
    case "BlogPost": return { view, slug: name }
    case "BlogEditor": return { view, id: name.toLowerCase() === "new" ? undefined : name }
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
    case "BlogPost": return target.slug.trim() === "" ? "/blog" : `/blog/${target.slug.trim()}`
    case "BlogEditor": return `/blog/manage/${target.id?.trim() ? target.id.trim() : "new"}`
    default: {
      const _exhaustive: never = target
      return _exhaustive
    }
  }
}
