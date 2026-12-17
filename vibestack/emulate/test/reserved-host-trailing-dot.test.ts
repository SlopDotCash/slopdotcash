import { describe, expect, it } from "vitest";
import { isReservedRfc2606Host } from "../registry.ts";
describe("isReservedRfc2606Host", () => {
  it("treats a trailing-dot reserved host as reserved", () => {
    expect(isReservedRfc2606Host("example.com.")).toBe(true);
    expect(isReservedRfc2606Host("api.example.org.")).toBe(true);
    expect(isReservedRfc2606Host("localhost.")).toBe(true);
  });
  it("still rejects ordinary hosts", () => {
    expect(isReservedRfc2606Host("example.com.evil.test")).toBe(false);
    expect(isReservedRfc2606Host("api.github.com.")).toBe(false);
  });
});
