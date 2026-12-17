import { describe, expect, it } from "vitest";
import { nearMissRole } from "../../gen/classify.ts";

describe("nearMissRole", () => {
  it("lets ordinary helper names through", () => {
    expect(nearMissRole("lawful")).toBeUndefined();
    expect(nearMissRole("lawyer")).toBeUndefined();
    expect(nearMissRole("stepwise")).toBeUndefined();
  });
  it("still catches near-miss rules and lets real rules through", () => {
    expect(nearMissRole("alwayson")).toBe("always");
    expect(nearMissRole("lawValid")).toBeUndefined();
    expect(nearMissRole("stepValid")).toBeUndefined();
  });
});
