// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { handleOf, unknownHandle } from "../src/projects/feed/text.ts";

describe("feed handle", () => {
  it("a handle under a reserved top-level domain is not a handle", () => {
    for (const handle of ["alice.example", "alice.test", "alice.localhost", "alice.local", "alice.internal", "alice.onion", "sub.handle.invalid"]) {
      expect(handleOf(handle)).toBe(unknownHandle);
    }
    expect(handleOf("charter.slop.cash")).toBe("charter.slop.cash");
    expect(handleOf("someone-1.bsky.social")).toBe("someone-1.bsky.social");
  });
});
