import { describe, expect, it } from "vitest";
import { jsonText } from "../src/solana/bytes.ts";
describe("json text circular", () => {
  it("a circular or BigInt value still writes as null instead of throwing", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(jsonText(circular)).toBe("null");
    expect(jsonText({ n: 1n })).toBe("null");
    expect(jsonText({ ok: true })).toBe('{"ok":true}');
  });
});
