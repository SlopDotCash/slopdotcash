import { afterEach, describe, expect, test, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("publicRead byte limit shape", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("refuses a byte limit that cannot bound the read, before fetching", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    for (const maxBytes of [Number.NaN, -1, 1.5, Number.POSITIVE_INFINITY]) {
      await expect(readText("https://slop.cash", "/test.json", maxBytes)).rejects.toThrow("/test.json needs a non-negative integer byte limit");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("still reads within a usable limit", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 200 }))));
    await expect(readText("https://slop.cash", "/test.json", 2)).resolves.toBe("{}");
  });
});
