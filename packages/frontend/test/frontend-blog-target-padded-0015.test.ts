// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { describe, expect, it } from "vitest";
import { blogTargetKey } from "../src/screens/blog/target.ts";

describe("blog target recording spelling", () => {
  it("names a padded blog target the same as an ordinary one", () => {
    expect(blogTargetKey({ view: " BlogPost ", slug: " hello-world " } as never)).toBe("/blog/hello-world");
    expect(blogTargetKey({ view: "blogeditor", id: " New " } as never)).toBe("/blog/manage/new");
    expect(blogTargetKey({ view: " BlogEditor ", id: " 42 " } as never)).toBe("/blog/manage/42");
    expect(blogTargetKey({ view: " BlogManage " } as never)).toBe("/blog/manage");
  });

  it("still names an ordinary blog target as before", () => {
    expect(blogTargetKey({ view: "BlogIndex" })).toBe("/blog");
    expect(blogTargetKey({ view: "BlogPost", slug: "hello-world" })).toBe("/blog/hello-world");
    expect(blogTargetKey({ view: "BlogEditor", id: undefined })).toBe("/blog/manage/new");
  });
});
