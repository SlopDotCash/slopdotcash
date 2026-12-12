// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { characterCount } from "../src/projects/wantedItems/text.ts";
import { handleOf } from "../src/projects/feed/text.ts";

describe("wanted item text characters", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(4))).toBe(4);
    expect(characterCount("🚀".repeat(2001))).toBe(2001);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});

describe("feed handle canonical case", () => {
  it("lowercases a valid handle instead of falling back to someone", () => {
    expect(handleOf("alice.example.com")).toBe("alice.example.com");
    expect(handleOf("Alice.Example.com")).toBe("alice.example.com");
    expect(handleOf("ALICE.EXAMPLE.COM")).toBe("alice.example.com");
    expect(handleOf("Handle.Invalid")).toBe("someone");
    expect(handleOf("bad_handle.example.com")).toBe("someone");
    expect(handleOf(undefined)).toBe("someone");
  });
});
