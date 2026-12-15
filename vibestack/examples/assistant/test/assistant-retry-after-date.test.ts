import { afterEach, describe, expect, it, vi } from "vitest";
import { requestJson } from "./emulator.ts";

describe("requestJson retry-after", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("an HTTP-date Retry-After is read as seconds from now", async () => {
    const date = new Date(Date.now() + 90_000).toUTCString();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ ok: true }), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": date },
    }));
    const res = await requestJson("http://emulator.test", "GET", "/v1/world/page");
    expect(res.retryAfter).toBeGreaterThanOrEqual(88);
    expect(res.retryAfter).toBeLessThanOrEqual(90);
  });

  it("a numeric Retry-After still reads as seconds", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ ok: true }), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "7" },
    }));
    expect((await requestJson("http://emulator.test", "GET", "/v1/world/page")).retryAfter).toBe(7);
  });
});
