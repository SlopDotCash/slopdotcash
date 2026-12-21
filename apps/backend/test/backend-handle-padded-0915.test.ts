// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { handleOf, unknownHandle } from "../src/projects/feed/text.ts";

describe("handle reading", () => {
  it("reads a padded handle as its author", () => {
    expect(handleOf(" example.com ")).toBe("example.com");
    expect(handleOf(" handle.invalid ")).toBe(unknownHandle);
    expect(handleOf(" -bad.example ")).toBe(unknownHandle);
  });
});
