// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { describe, expect, it } from "vitest";
import { targetIdOf } from "../src/platform/hashScroll.ts";

describe("fragment target", () => {
  it("names the section after the hash", () => {
    expect(targetIdOf("#section")).toBe("section");
    expect(targetIdOf("#a%20b")).toBe("a b");
  });
  it("names nothing without a hash or with an unreadable escape", () => {
    expect(targetIdOf("section")).toBe("");
    expect(targetIdOf("")).toBe("");
    expect(targetIdOf("#%E0%A4%A")).toBe("");
  });
});
