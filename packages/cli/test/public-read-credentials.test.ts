import { afterEach, describe, expect, test, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("publicRead credential-bearing URLs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("refuses a same-origin path that carries credentials before fetching", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    await expect(readText("https://slop.cash", "//user:pass@slop.cash/data.json", 1024)).rejects.toThrow(
      "//user:pass@slop.cash/data.json escapes origin https://slop.cash",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("refuses a redirect whose location carries credentials", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(null, { status: 302, headers: { location: "//user:pass@slop.cash/data.json" } }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(readText("https://slop.cash", "/data.json", 1024)).rejects.toThrow(
      "/data.json escapes origin https://slop.cash",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
