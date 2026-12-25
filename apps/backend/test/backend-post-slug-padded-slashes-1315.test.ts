import { describe, expect, it } from "vitest";
import { playerAddress, postAddress } from "../src/blog/feed.ts";

describe("post slug padding reading", () => {
  it("reads a padded or slash-wrapped slug as that slug", () => {
    expect(postAddress("hello-world")).toBe("https://slop.cash/blog/hello-world");
    expect(postAddress(" hello-world ")).toBe("https://slop.cash/blog/hello-world");
    expect(postAddress("/hello-world/")).toBe("https://slop.cash/blog/hello-world");
    expect(playerAddress(" /hello-world/ ")).toBe("https://slop.cash/api/v1/blog/posts/hello-world/player");
  });
});
