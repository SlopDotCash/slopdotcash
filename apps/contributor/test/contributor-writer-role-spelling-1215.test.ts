// spec/contributor/sessionExchange.md, "Assertion consumption survives signing errors and a lost session reply"
import { describe, expect, it } from "vitest";
import { roleKept, writerRole } from "../src/session/bearer.ts";

describe("writer role spelling reading", () => {
  it("reads a capitalised, padded or hyphenated role as that role", () => {
    expect(writerRole("contributor")).toBe(true);
    expect(writerRole(" Contributor ")).toBe(true);
    expect(writerRole("project-owner")).toBe(true);
    expect(writerRole("OPERATOR")).toBe(true);
    expect(writerRole("viewer")).toBe(false);
    expect(roleKept("operator", false)).toBe(false);
    expect(roleKept(" Operator ", false)).toBe(false);
    expect(roleKept("operator", true)).toBe(true);
    expect(roleKept("contributor", false)).toBe(true);
  });
});
