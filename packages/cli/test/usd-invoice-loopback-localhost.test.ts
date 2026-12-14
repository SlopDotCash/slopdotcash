import { describe, expect, it } from "vitest";
import { isLoopbackOrigin } from "../src/commands/usdInvoice.ts";

describe("isLoopbackOrigin", () => {
  it("reads a subdomain of localhost as loopback", () => {
    expect(isLoopbackOrigin("http://app.localhost:4466")).toBe(true);
    expect(isLoopbackOrigin("http://deep.app.localhost.:4466")).toBe(true);
    expect(isLoopbackOrigin("http://localhost:4466")).toBe(true);
    expect(isLoopbackOrigin("http://127.0.0.1:4466")).toBe(true);
  });

  it("still refuses lookalike hosts", () => {
    expect(isLoopbackOrigin("http://localhost.example.com:4466")).toBe(false);
    expect(isLoopbackOrigin("http://notlocalhost:4466")).toBe(false);
    expect(isLoopbackOrigin("http://example.com:4466")).toBe(false);
  });
});
