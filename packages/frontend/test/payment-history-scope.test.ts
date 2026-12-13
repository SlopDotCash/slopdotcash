// spec/frontend/paymentHistory.md, "Rows publish only after the final page, and every inconsistency is an error"
import { describe, expect, it } from "vitest";
import { directInScope, vaultInScope } from "../src/reads/payments.vibe";

const direct = { projectId: "alpha", githubUserId: "101" } as never;
const vault = { projectId: "alpha" } as never;

describe("payment history scope", () => {
  it("a direct row belongs only to its project scope", () => {
    expect(directInScope(direct, { kind: "project", projectId: "alpha" })).toBe(true);
    expect(directInScope(direct, { kind: "project", projectId: "beta" })).toBe(false);
  });

  it("a direct row belongs only to its actor scope", () => {
    expect(directInScope(direct, { kind: "actor", githubUserId: "101" })).toBe(true);
    expect(directInScope(direct, { kind: "actor", githubUserId: "202" })).toBe(false);
  });

  it("a vault row belongs only to its project scope", () => {
    expect(vaultInScope(vault, { kind: "project", projectId: "alpha" })).toBe(true);
    expect(vaultInScope(vault, { kind: "project", projectId: "beta" })).toBe(false);
  });

  it("a vault row is in scope for the all and actor reads", () => {
    expect(vaultInScope(vault, { kind: "all" })).toBe(true);
    expect(vaultInScope(vault, { kind: "actor", githubUserId: "101" })).toBe(true);
  });
});
