import { describe, expect, it } from "vitest";
import { plan } from "../variants.ts";

const found = (name: string) => ({
  name: "Card", file: "Card.tsx", line: 1, description: "", package: "app",
  props: [{ name, kind: "string" as const, required: true }], design: [], inherited: [],
});

describe("plan", () => {
  it("gives a required prop named like a prototype member a value", () => {
    const result = plan(found("toString") as never, 10);
    expect(result.diagnostics).toEqual([]);
    expect(result.catalog[0]?.args).toEqual({ toString: "To String" });
  });
  it("gives a required prop named __proto__ a value", () => {
    const result = plan(found("__proto__") as never, 10);
    expect(result.diagnostics).toEqual([]);
    expect(Object.hasOwn(result.catalog[0]?.args ?? {}, "__proto__")).toBe(true);
    expect(result.catalog[0]?.args["__proto__"]).toBe("Proto");
    expect(JSON.stringify(result.catalog[0]?.args)).toBe('{"__proto__":"Proto"}');
    expect(result.base).toContain('["__proto__"]: "Proto"');
  });
  it("still gives an ordinary required prop a value", () => {
    expect(plan(found("label") as never, 10).catalog[0]?.args).toEqual({ label: "Label" });
  });
});
