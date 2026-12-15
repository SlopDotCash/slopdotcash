import { describe, expect, it } from "vitest";
import { fetch as cacheFetch } from "../../remote-cache.ts";

const read = "r".repeat(40);
const write = "w".repeat(40);
const env = {
  CACHE_BUCKET: { get: async () => null, head: async () => null, put: async () => null },
  CACHE_READ_TOKEN: read,
  CACHE_WRITE_TOKEN: write,
};

describe("the Authorization scheme", () => {
  it("is read in any letter case", async () => {
    for (const scheme of ["Bearer", "bearer", "BEARER"]) {
      const response = await cacheFetch(
        new Request("https://cache.example/v8/artifacts/status", { headers: { Authorization: `${scheme} ${read}` } }),
        env,
      );
      expect(response.status).toBe(200);
    }
    const refused = await cacheFetch(
      new Request("https://cache.example/v8/artifacts/status", { headers: { Authorization: `bearer ${"x".repeat(40)}` } }),
      env,
    );
    expect(refused.status).toBe(401);
  });
});
