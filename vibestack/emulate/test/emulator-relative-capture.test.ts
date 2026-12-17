import { describe, expect, it } from "vitest";
import { resolveEmulatorTarget } from "../cli.ts";

describe("resolveEmulatorTarget", () => {
  it("keeps the path and query of a relative capture URL", () => {
    expect(resolveEmulatorTarget("http://127.0.0.1:3000", undefined, "/api/items?page=2"))
      .toEqual({ origin: "http://127.0.0.1:3000", requestPath: "/api/items?page=2" });
    expect(resolveEmulatorTarget("http://127.0.0.1:3000", undefined, "api/items"))
      .toEqual({ origin: "http://127.0.0.1:3000", requestPath: "/api/items" });
  });
  it("still prefers an explicit path and an absolute capture URL path", () => {
    expect(resolveEmulatorTarget("http://127.0.0.1:3000", "health", "/api").requestPath).toBe("/health");
    expect(resolveEmulatorTarget("http://127.0.0.1:3000", undefined, "https://example.com/a?b=1").requestPath).toBe("/a?b=1");
  });
});
