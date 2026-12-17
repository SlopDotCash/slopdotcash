import { describe, expect, it } from "vitest";
import { parsePkgDigests } from "../../cache.ts";
describe("parsePkgDigests", () => {
  it("rejects an array table and a non-finite or negative timestamp", () => {
    expect(parsePkgDigests([{ sig: "s", digest: "d", at: 1 }])).toEqual({});
    const parsed = parsePkgDigests({
      a: { sig: "s", digest: "d", at: Number.POSITIVE_INFINITY },
      b: { sig: "s", digest: "d", at: -5 },
      c: { sig: "s", digest: "d", at: 42 },
    });
    expect(parsed.a?.at).toBe(0);
    expect(parsed.b?.at).toBe(0);
    expect(parsed.c?.at).toBe(42);
  });
  it("keeps a __proto__ key as an own entry", () => {
    const parsed = parsePkgDigests(JSON.parse('{"__proto__":{"sig":"s","digest":"d","at":1}}'));
    expect(Object.hasOwn(parsed, "__proto__")).toBe(true);
  });
});
