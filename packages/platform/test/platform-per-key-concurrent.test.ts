import { describe, expect, it } from "vitest";
import { perKey } from "../src/testing/area.ts";
describe("perKey", () => {
  it("concurrent gets for one key start once and share the result", async () => {
    let starts = 0;
    const cache = perKey(async () => { starts += 1; await Promise.resolve(); return { starts }; });
    const [a, b] = await Promise.all([cache.get("k"), cache.get("k")]);
    expect(starts).toBe(1);
    expect(a).toBe(b);
  });
  it("a failed start can be retried", async () => {
    let starts = 0;
    const cache = perKey(async () => { starts += 1; if (starts === 1) throw new Error("no"); return starts; });
    await expect(cache.get("k")).rejects.toThrow("no");
    await expect(cache.get("k")).resolves.toBe(2);
  });
});
