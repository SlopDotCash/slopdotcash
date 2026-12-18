// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { describe, expect, it } from "vitest";
import { blogTargetKey } from "../src/screens/blog/target.ts";

describe("blogTargetKey", () => {
  it("a slug carrying a slash does not key the same runtime as the editor", () => {
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/new" })).not.toBe(blogTargetKey({ view: "BlogEditor", id: undefined }));
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/7" })).not.toBe(blogTargetKey({ view: "BlogEditor", id: "7" }));
    expect(blogTargetKey({ view: "BlogPost", slug: "hello" })).toBe("/blog/hello");
    expect(blogTargetKey({ view: "BlogManage" })).toBe("/blog/manage");
  });
});
