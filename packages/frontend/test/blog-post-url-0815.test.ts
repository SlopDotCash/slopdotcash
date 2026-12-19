// spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { describe, expect, it } from "vitest";
import { postUrlOf, shareHrefOf } from "../src/screens/blog/BlogBody.tsx";

describe("blog post address", () => {
  it("names an ordinary slug as before", () => {
    expect(postUrlOf("hello-world")).toBe("https://slop.cash/blog/hello-world");
  });

  it("keeps a slug in one path segment", () => {
    expect(postUrlOf("hello world?x#y")).toBe("https://slop.cash/blog/hello%20world%3Fx%23y");
    expect(postUrlOf("../account")).toBe("https://slop.cash/blog/..%2Faccount");
    expect(shareHrefOf({ slug: "a/b", title: "T", video: null })).toContain(encodeURIComponent("https://slop.cash/blog/a%2Fb"));
  });
});
