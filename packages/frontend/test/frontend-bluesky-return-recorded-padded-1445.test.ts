// spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { describe, expect, it } from "vitest";
import { blueskyReturnOf } from "../src/screens/projects/blueskyReply.ts";
describe("Bluesky return recording spelling", () => {
  it("reads a padded return the same as an ordinary one", () => {
    expect(blueskyReturnOf("?bluesky=%20Connected%20")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=CANCELLED")).toBe("ReturnCancelled");
    expect(blueskyReturnOf("?bluesky=%20Unsupported%20")).toBe("ReturnUnsupported");
  });
  it("still reads an ordinary return as before", () => {
    expect(blueskyReturnOf("?bluesky=connected")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=failed")).toBe("ReturnFailed");
    expect(blueskyReturnOf("?bluesky=mystery")).toBe("ReturnFailed");
    expect(blueskyReturnOf("")).toBe("NoReturn");
  });
});
