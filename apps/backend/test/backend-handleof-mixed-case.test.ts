import { describe, expect, it } from "vitest";
import { handleOf } from "../src/projects/feed/text.ts";

describe("handleOf", () => {
  it("normalizes mixed-case ATProto handles instead of displaying someone", () => {
    expect(handleOf("Alice.Example.com")).toBe("alice.example.com");
    expect(handleOf("ALICE.BSKY.SOCIAL")).toBe("alice.bsky.social");
    expect(handleOf("alice.bsky.social")).toBe("alice.bsky.social");
    expect(handleOf("Handle.Invalid")).toBe("someone");
    expect(handleOf("not a handle")).toBe("someone");
    expect(handleOf(undefined)).toBe("someone");
  });
});
