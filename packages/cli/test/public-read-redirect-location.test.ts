import { afterEach, describe, expect, test, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("publicRead redirect location", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("refuses an empty redirect location instead of requesting the same URL again", async () => {
    const seenUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL | Request) => {
        seenUrls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
        return Promise.resolve(new Response(null, { status: 302, headers: { location: "" } }));
      }),
    );
    let message = "";
    try {
      await readText("https://slop.cash", "/empty.json", 1024);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("redirect");
    expect(seenUrls).toEqual(["https://slop.cash/empty.json"]);
  });

  test("refuses a redirect with no usable location by name", async () => {
    for (const headers of [{}, { location: "http://[bad" }]) {
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 302, headers }))));
      let message = "";
      try {
        await readText("https://slop.cash", "/nowhere.json", 1024);
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toContain("redirect");
    }
  });
});
