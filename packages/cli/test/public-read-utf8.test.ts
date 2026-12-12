import { afterEach, describe, expect, test, vi } from "vitest";
import { readJson, readText } from "../src/commands/publicRead.ts";

describe("publicRead UTF-8 decoding", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("rejects a JSON body containing invalid UTF-8 instead of decoding replacement characters", async () => {
    const bytes = new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(bytes, { status: 200 }))));
    await expect(readJson("https://slop.cash", "/record.json")).rejects.toThrow();
  });

  test("still reads valid multibyte UTF-8", async () => {
    const body = JSON.stringify({ label: "café — 東京" });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(body, { status: 200 }))));
    await expect(readText("https://slop.cash", "/record.json", 1024)).resolves.toBe(body);
  });
});
