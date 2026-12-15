// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { handleOf, unknownHandle } from "../src/projects/feed/text.ts";

describe("project feed handles", () => {
  it("serves no handle under the reserved invalid top-level domain", () => {
    expect(handleOf("handle.invalid")).toBe(unknownHandle);
    expect(handleOf("alice.handle.invalid")).toBe(unknownHandle);
    expect(handleOf("alice.invalid")).toBe(unknownHandle);
  });

  it("still serves ordinary handles", () => {
    expect(handleOf("alice.example.com")).toBe("alice.example.com");
    expect(handleOf("invalid.example.com")).toBe("invalid.example.com");
  });

  it("serves no uppercase or trailing-dot spelling of the invalid domain either", () => {
    expect(handleOf("alice.INVALID")).toBe(unknownHandle);
    expect(handleOf("alice.invalid.")).toBe(unknownHandle);
  });
});
