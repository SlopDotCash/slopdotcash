import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival sources in capitals or with underscores", () => {
  it("records them in the canonical spelling", () => {
    expect(sourceOf("ProductHunt")).toBe("producthunt");
    expect(sourceOf("product_hunt")).toBe("product-hunt");
    expect(sourceOf("hn")).toBe("hn");
    expect(sourceOf("bad source!")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf(undefined)).toBeNull();
  });
});
