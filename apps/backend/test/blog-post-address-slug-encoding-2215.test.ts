// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { playerAddress, postAddress } from "../src/blog/feed.ts";

describe("a blog slug with spaces or path marks", () => {
  it("stays one encoded address segment", () => {
    expect(postAddress("hello world")).toBe("https://slop.cash/blog/hello%20world");
    expect(postAddress("a/b?x#y")).toBe("https://slop.cash/blog/a%2Fb%3Fx%23y");
    expect(playerAddress("a b/c")).toBe("https://slop.cash/api/v1/blog/posts/a%20b%2Fc/player");
  });

  it("still addresses an ordinary slug exactly as before", () => {
    expect(postAddress("hello-world")).toBe("https://slop.cash/blog/hello-world");
    expect(playerAddress("hello-world")).toBe("https://slop.cash/api/v1/blog/posts/hello-world/player");
  });
});
