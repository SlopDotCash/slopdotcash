import { describe, expect, it } from "vitest";
import { handleOf } from "../src/projects/feed/text.ts";

describe("feed handles in capitals or with a trailing dot", () => {
  it("still names the handle in its canonical spelling", () => {
    expect(handleOf("Alice.Example.COM")).toBe("alice.example.com");
    expect(handleOf("alice.example.com.")).toBe("alice.example.com");
    expect(handleOf("alice.example.com")).toBe("alice.example.com");
    expect(handleOf("Handle.Invalid")).toBe("someone");
    expect(handleOf("not a handle")).toBe("someone");
    expect(handleOf("")).toBe("someone");
    expect(handleOf(123)).toBe("someone");
  });
});
