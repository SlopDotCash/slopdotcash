// spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { describe, expect, it } from "vitest";
import { blueskyReturnOf } from "../src/screens/projects/blueskyReply.ts";

describe("blueskyReturnOf", () => {
  it("an outcome with capitals or surrounding space reads as its outcome", () => {
    expect(blueskyReturnOf("?bluesky=Connected")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=%20cancelled%20")).toBe("ReturnCancelled");
    expect(blueskyReturnOf("?bluesky=connected")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=unknown")).toBe("ReturnFailed");
    expect(blueskyReturnOf("")).toBe("NoReturn");
  });
});
