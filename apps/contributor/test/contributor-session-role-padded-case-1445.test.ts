import { describe, expect, it } from "vitest";
import { roleKept, writerRole } from "../src/session/bearer.ts";

describe("session role spelling reading", () => {
  it("reads a padded or capitalised role as that role", () => {
    expect(writerRole("contributor")).toBe(true);
    expect(writerRole(" Contributor ")).toBe(true);
    expect(writerRole("PROJECT-OWNER")).toBe(true);
    expect(writerRole(" Operator ")).toBe(true);
    expect(writerRole("viewer")).toBe(false);
    expect(roleKept("operator", false)).toBe(false);
    expect(roleKept(" Operator ", false)).toBe(false);
    expect(roleKept("OPERATOR", true)).toBe(true);
    expect(roleKept("contributor", false)).toBe(true);
  });
});
