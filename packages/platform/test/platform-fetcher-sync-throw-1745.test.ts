import { describe, expect, it } from "vitest";
import { fetchVia } from "../src/fetcher.ts";

describe("a fetcher binding that throws synchronously", () => {
  it("answers with a rejected promise instead of escaping", async () => {
    const via = fetchVia({ fetch: () => { throw new Error("binding down"); } } as never);
    await expect(via("https://example.com/")).rejects.toThrow("binding down");
  });
  it("still passes an ordinary request through", async () => {
    const seen: string[] = [];
    const via = fetchVia({ fetch: async (request: Request) => { seen.push(request.url); return new Response("ok", { status: 200 }); } } as never);
    const answer = await via("https://example.com/path");
    expect(answer.status).toBe(200);
    expect(seen).toEqual(["https://example.com/path"]);
  });
});
