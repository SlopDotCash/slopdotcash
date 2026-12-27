// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { describe, expect, it } from "vitest";
import { xPostPattern } from "../src/blog/body.ts";

describe("blog X post status address hosts", () => {
  it("accepts the same X hosts as a project X link", () => {
    for (const host of ["x.com", "www.x.com", "mobile.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com", "m.twitter.com"]) {
      expect(xPostPattern.test(`https://${host}/slopcash/status/1234567890`), host).toBe(true);
    }
  });

  it("still refuses other hosts and shapes", () => {
    for (const url of [
      "https://m.x.com/slopcash/status/1234567890",
      "https://x.com.evil.example/slopcash/status/1234567890",
      "https://www.x.com.evil.example/slopcash/status/1234567890",
      "https://evil.example/slopcash/status/1234567890",
      "http://www.x.com/slopcash/status/1234567890",
      "https://www.x.com/slopcash/status/0",
      "https://www.x.com/slopcash/status/123?s=20",
    ]) {
      expect(xPostPattern.test(url), url).toBe(false);
    }
  });
});
