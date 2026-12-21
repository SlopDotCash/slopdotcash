// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { handleOf } from "../src/projects/feed/text.ts";

describe("feed handle case", () => {
  it("reads a handle written in another case as the account it names", () => {
    expect(handleOf("Alice.Bsky.Social")).toBe("alice.bsky.social");
    expect(handleOf("HANDLE.INVALID")).toBe("someone");
  });
  it("still reads an ordinary lowercase handle unchanged", () => {
    expect(handleOf("alice.bsky.social")).toBe("alice.bsky.social");
  });
});
