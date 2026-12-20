// spec/contributor/sessionExchange.md, "Assertion consumption survives signing errors and a lost session reply"
import { describe, expect, it } from "vitest";
import { roleKept, writerRole } from "../src/session/bearer.ts";

describe("bearer roles", () => {
  it("keeps a listed operator and other roles", () => {
    expect(roleKept("operator", true)).toBe(true);
    expect(roleKept("contributor", false)).toBe(true);
    expect(writerRole("project_owner")).toBe(true);
  });
  it("reads an operator role in another spelling as the operator role", () => {
    expect(roleKept("Operator", false)).toBe(false);
    expect(roleKept(" operator ", false)).toBe(false);
    expect(writerRole(" Contributor ")).toBe(true);
    expect(writerRole("reader")).toBe(false);
  });
});
