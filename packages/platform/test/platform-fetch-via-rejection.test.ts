import { describe, expect, it } from "vitest";
import { fetchVia } from "../src/fetcher.ts";
describe("fetch via rejection", () => {
  it("an unusable address rejects instead of throwing at the call", async () => {
    const fetcher = { fetch: async (request: Request) => new Response(request.url) };
    await expect(fetchVia(fetcher)("::bad")).rejects.toThrow();
    await expect((await fetchVia(fetcher)("https://example.test/")).text()).resolves.toBe("https://example.test/");
  });
});
