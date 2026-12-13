import { afterEach, describe, expect, test, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("publicRead blank redirect location", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("answers a redirect whose Location is blank instead of refetching the same address", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 302, headers: { location: "" } })));
    vi.stubGlobal("fetch", fetchMock);
    await expect(readText("https://slop.cash", "/data.json", 1024)).rejects.toThrow("/data.json answered 302");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("still follows a redirect that names a same-origin address", async () => {
    const seenUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        seenUrls.push(url);
        if (url === "https://slop.cash/old.json") {
          return Promise.resolve(new Response(null, { status: 302, headers: { location: "/new.json" } }));
        }
        return Promise.resolve(new Response("{}", { status: 200 }));
      }),
    );
    await expect(readText("https://slop.cash", "/old.json", 1024)).resolves.toBe("{}");
    expect(seenUrls).toEqual(["https://slop.cash/old.json", "https://slop.cash/new.json"]);
  });
});
