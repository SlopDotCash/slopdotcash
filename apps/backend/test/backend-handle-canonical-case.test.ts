// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { handleOf } from "../src/projects/feed/text.ts";

describe("backend feed handle", () => {
  it("a handle named in another case still names its account", () => {
    expect(handleOf("alice.bsky.social")).toBe("alice.bsky.social");
    expect(handleOf("Alice.Bsky.Social")).toBe("alice.bsky.social");
    expect(handleOf("ALICE.BSKY.SOCIAL.")).toBe("alice.bsky.social");
    expect(handleOf("mar\u212A.example.com")).toBe("someone");
    expect(handleOf("handle.invalid")).toBe("someone");
    expect(handleOf("HANDLE.INVALID")).toBe("someone");
    expect(handleOf("not a handle")).toBe("someone");
    expect(handleOf(42)).toBe("someone");
  });
});
