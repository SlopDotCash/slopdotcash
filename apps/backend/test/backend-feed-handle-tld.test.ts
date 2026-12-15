// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"; spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in"
import { describe, expect, it } from "vitest";
import { handleOf, unknownHandle } from "../src/projects/feed/text.ts";

describe("Bluesky handle top-level domains", () => {
  it("refuses handles under AT Protocol disallowed top-level domains", () => {
    for (const handle of ["alice.alt", "alice.arpa", "alice.example", "alice.internal", "alice.invalid", "alice.local", "alice.localhost", "alice.onion", "handle.invalid"]) {
      expect(handleOf(handle)).toBe(unknownHandle);
    }
  });

  it("keeps ordinary handles, including example as a non-final label", () => {
    expect(handleOf("alice.bsky.social")).toBe("alice.bsky.social");
    expect(handleOf("dave.example.com")).toBe("dave.example.com");
  });
});
