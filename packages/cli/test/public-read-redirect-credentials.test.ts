import { afterEach, describe, expect, test, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("publicRead credential confinement", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("refuses a redirect that carries credentials without fetching its target", async () => {
    const seenUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        seenUrls.push(url);
        if (url === "https://slop.cash/data.json") {
          return Promise.resolve(
            new Response(null, { status: 302, headers: { location: "https://user:pass@slop.cash/real.json" } }),
          );
        }
        return Promise.resolve(new Response("{}", { status: 200 }));
      }),
    );
    let message = "";
    try {
      await readText("https://slop.cash", "/data.json", 1024);
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("credentials");
    expect(seenUrls).toEqual(["https://slop.cash/data.json"]);
  });

  test("refuses a credential-bearing path before fetching", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    let message = "";
    try {
      await readText("https://slop.cash", "https://user:pass@slop.cash/data.json", 1024);
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("credentials");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
