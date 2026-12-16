// spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { describe, expect, it } from "vitest";
import { blueskyReturnOf } from "../src/screens/projects/blueskyReply.ts";

describe("Bluesky return outcome", () => {
  it("reads the outcome whatever letter case it is written in", () => {
    expect(blueskyReturnOf("?bluesky=Connected")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=CANCELLED")).toBe("ReturnCancelled");
    expect(blueskyReturnOf("?bluesky=unknown")).toBe("ReturnFailed");
    expect(blueskyReturnOf("")).toBe("NoReturn");
  });
});
