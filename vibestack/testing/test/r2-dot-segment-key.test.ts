import { describe, expect, it } from "vitest";
import { createR2BucketClient } from "../../alchemy.ts";

describe("R2 object keys with dot segments", () => {
  it("refuses a dot segment instead of normalizing onto another object", async () => {
    const urls: string[] = [];
    const client = createR2BucketClient({
      kind: "api", accountId: "acct", bucket: "bucket", apiToken: "token", maxRetries: 0,
      fetch: async (input) => { urls.push(String(input)); return new Response("ok", { status: 200 }); },
    });
    await expect(client.read("a/../b.txt")).rejects.toThrow("dot segment");
    await expect(client.read("./c.txt")).rejects.toThrow("dot segment");
    await client.read("a/.../d.txt");
    await client.read("a/.hidden/e..txt");
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("/objects/a/.../d.txt");
  });
});
