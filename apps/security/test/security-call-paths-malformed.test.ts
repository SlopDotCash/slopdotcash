import { describe, expect, it } from "vitest";
import { callPaths } from "../src/scanner/review/batches.ts";
const call = (evidence: string) => ({ evidence, inputSha256: "", items: 0, estimatedTokens: 0 }) as never;
describe("call paths malformed", () => {
  it("unreadable evidence names no call paths instead of throwing", () => {
    expect(callPaths(call("{"))).toEqual(new Set());
    expect(callPaths(call("{}"))).toEqual(new Set());
    expect(callPaths(call(JSON.stringify({ items: [{ id: "src/a.ts#L1" }], sameBytesAs: { x: ["src/b.ts"] } })))).toEqual(new Set(["src/a.ts", "src/b.ts"]));
  });
});
