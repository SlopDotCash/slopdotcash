// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { describe, expect, it } from "vitest";
import { blogTargetKey } from "../src/screens/blog/target.ts";

describe("blog target key", () => {
  it("a post slug with a slash does not key like the editor", () => {
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/new" })).not.toBe(blogTargetKey({ view: "BlogEditor", id: undefined }));
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/42" })).not.toBe(blogTargetKey({ view: "BlogEditor", id: "42" }));
    expect(blogTargetKey({ view: "BlogPost", slug: "hello-world" })).toBe("/blog/hello-world");
    expect(blogTargetKey({ view: "BlogEditor", id: undefined })).toBe("/blog/manage/new");
  });
});
