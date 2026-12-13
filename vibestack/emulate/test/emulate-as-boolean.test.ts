import { describe, expect, it } from "vitest";
import { asBoolean } from "../server.ts";

describe("asBoolean", () => {
  it("reads padded and capitalised query/form booleans", () => {
    expect(asBoolean("True")).toBe(true);
    expect(asBoolean(" TRUE ")).toBe(true);
    expect(asBoolean(" false ")).toBe(false);
    expect(asBoolean("1")).toBe(true);
    expect(asBoolean("0")).toBe(false);
    expect(asBoolean("yes")).toBeUndefined();
    expect(asBoolean(true)).toBe(true);
  });
});
