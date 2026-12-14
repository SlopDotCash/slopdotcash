// spec/backend/blog.md, "oEmbed answers a published post's address with a player no larger than the consumer asked for"
import { describe, expect, it } from "vitest";
import { postSlugOf } from "../src/blog/routes.vibe";

describe("postSlugOf", () => {
  it("answers only the post address itself, not a userinfo or port spelling of it", () => {
    expect(postSlugOf("https://slop.cash/blog/hello-world")).toBe("hello-world");
    expect(postSlugOf("https://www.slop.cash/blog/hello-world/")).toBe("hello-world");
    expect(postSlugOf("https://slop.cash/blog/hello-world?utm_source=share")).toBe("hello-world");
    expect(postSlugOf("https://user@slop.cash/blog/hello-world")).toBeUndefined();
    expect(postSlugOf("https://user:secret@slop.cash/blog/hello-world")).toBeUndefined();
    expect(postSlugOf("https://slop.cash:8443/blog/hello-world")).toBeUndefined();
  });
});
