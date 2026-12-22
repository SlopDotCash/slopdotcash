// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { blogViewOf } from "../../../gen/frontend__blog.ts"

export type BlogTarget =
  | { readonly view: "BlogIndex" }
  | { readonly view: "BlogPost"; readonly slug: string }
  | { readonly view: "BlogManage" }
  | { readonly view: "BlogEditor"; readonly id: string | undefined }

export function blogTargetOf(segments: string[]): BlogTarget | undefined {
  const view = blogViewOf(segments)
  const name = (segments.at(-1) ?? "").trim()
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
  const view = target.view.trim().toLowerCase()
  if (view === "blogmanage") return "/blog/manage"
  if (view === "blogpost") return `/blog/${"slug" in target ? target.slug.trim() : ""}`
  if (view === "blogeditor") {
    const id = "id" in target ? target.id?.trim() : undefined
    return `/blog/manage/${id && id.toLowerCase() !== "new" ? id : "new"}`
  }
  return "/blog"
}
