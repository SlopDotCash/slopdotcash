import { describe, expect, it } from "vitest";
import { isAllowedOrigin } from "../src/preview.ts";

describe("isAllowedOrigin", () => {
  it("accepts the IPv6 loopback origin like localhost", () => {
    expect(isAllowedOrigin("http://[::1]:5173", new Set())).toBe(true);
    expect(isAllowedOrigin("http://localhost:5173", new Set())).toBe(true);
    expect(isAllowedOrigin("http://127.0.0.1:5173", new Set())).toBe(true);
  });

  it("still refuses a non-loopback origin", () => {
    expect(isAllowedOrigin("http://[::2]:5173", new Set())).toBe(false);
    expect(isAllowedOrigin("https://example.com", new Set())).toBe(false);
  });
});
