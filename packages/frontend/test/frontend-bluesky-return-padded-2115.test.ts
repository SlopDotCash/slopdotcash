// spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { describe, expect, it } from "vitest";
import { blueskyReturnOf } from "../src/screens/projects/blueskyReply.ts";
describe("Bluesky return recorded padded or in capitals", () => {
  it("still reads as its outcome", () => {
    expect(blueskyReturnOf("?bluesky=%20Connected%20")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=CANCELLED")).toBe("ReturnCancelled");
    expect(blueskyReturnOf("?bluesky=Unsupported")).toBe("ReturnUnsupported");
    expect(blueskyReturnOf("?bluesky=FAILED")).toBe("ReturnFailed");
  });
  it("still reads an ordinary, unknown, blank or missing outcome as before", () => {
    expect(blueskyReturnOf("?bluesky=connected")).toBe("ReturnConnected");
    expect(blueskyReturnOf("?bluesky=unknown")).toBe("ReturnFailed");
    expect(blueskyReturnOf("?bluesky=%20")).toBe("ReturnFailed");
    expect(blueskyReturnOf("?other=connected")).toBe("NoReturn");
    expect(blueskyReturnOf("")).toBe("NoReturn");
  });
});
