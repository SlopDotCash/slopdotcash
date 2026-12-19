// spec/frontend/projectFeed.md, "A draft is kept through the sign-in, restored once after a connected return and then cleared"
import { blueskyOutcomeParameter } from "@repo/backend/client";
import { describe, expect, it } from "vitest";
import { blueskyReturnOf } from "../src/screens/projects/blueskyReply.ts";

describe("Bluesky sign-in return", () => {
  it("reads a connected return however its outcome is spelled", () => {
    expect(blueskyReturnOf(`?${blueskyOutcomeParameter}=%20Connected%20`)).toBe("ReturnConnected");
    expect(blueskyReturnOf(`?${blueskyOutcomeParameter}=CANCELLED`)).toBe("ReturnCancelled");
    expect(blueskyReturnOf("")).toBe("NoReturn");
  });
});
