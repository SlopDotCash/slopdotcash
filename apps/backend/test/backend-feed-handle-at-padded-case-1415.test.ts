import { describe, expect, it } from "vitest";
import { handleOf } from "../src/projects/feed/text.ts";

describe("feed handle spelling reading", () => {
  it("reads an @-prefixed, padded or capitalised handle as that handle", () => {
    expect(handleOf("alice.example.com")).toBe("alice.example.com");
    expect(handleOf("@alice.example.com")).toBe("alice.example.com");
    expect(handleOf(" @Alice.Example.COM ")).toBe("alice.example.com");
    expect(handleOf("@handle.invalid")).toBe("someone");
    expect(handleOf("not a handle")).toBe("someone");
    expect(handleOf(42)).toBe("someone");
  });
});
