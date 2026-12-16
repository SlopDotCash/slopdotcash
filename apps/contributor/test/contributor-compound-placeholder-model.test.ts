import { describe, expect, it } from "vitest";
import { isExactModelIdentifier } from "../src/client/identity/model.schema.ts";
describe("compound placeholder model", () => {
  it("a compound placeholder names no exact model", () => {
    expect(isExactModelIdentifier("unknown-model")).toBe(false);
    expect(isExactModelIdentifier("no-model")).toBe(false);
    expect(isExactModelIdentifier("not-applicable")).toBe(false);
    expect(isExactModelIdentifier("unknown")).toBe(false);
    expect(isExactModelIdentifier("gpt-5")).toBe(true);
  });
});
