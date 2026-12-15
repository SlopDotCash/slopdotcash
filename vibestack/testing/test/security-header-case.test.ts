import { describe, expect, it } from "vitest";
import { securityHeaders } from "../../alchemy.ts";

describe("securityHeaders", () => {
  it("replaces a default when the override is in another case", () => {
    const headers = securityHeaders({ "x-frame-options": "SAMEORIGIN" });
    expect(headers["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(Object.keys(headers).filter((key) => key.toLowerCase() === "x-frame-options")).toHaveLength(1);
  });
  it("keeps the defaults and adds new headers", () => {
    expect(securityHeaders()["X-Content-Type-Options"]).toBe("nosniff");
    expect(securityHeaders({ "X-Custom": "1" })["X-Custom"]).toBe("1");
  });
});
