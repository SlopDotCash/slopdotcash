// spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { describe, expect, it } from "vitest";
import { blueskyReturnOf } from "../src/screens/projects/blueskyReply.ts";

describe("Bluesky return recording spelling", () => {
  it("reads a padded return the same as an ordinary one", () => {
    expect(blueskyReturnOf("?bluesky=%20Connected%20")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=&bluesky=cancelled")).toBe("ReturnCancelled");
    expect(blueskyReturnOf("?bluesky=connected")).toBe("ReturnConnected");
  });

  it("still reads an unknown outcome as failed and none as no return", () => {
    expect(blueskyReturnOf("?bluesky=%20bogus%20")).toBe("ReturnFailed");
    expect(blueskyReturnOf("")).toBe("NoReturn");
    expect(blueskyReturnOf("?bluesky=")).toBe("NoReturn");
  });
});
