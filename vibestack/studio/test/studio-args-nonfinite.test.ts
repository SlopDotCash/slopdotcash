import { describe, expect, it } from "vitest";
import { argsParam } from "../src/page/Components.tsx";

describe("argsParam", () => {
  it("a non-finite number arg is left out, not sent to Storybook", () => {
    expect(argsParam({ count: Number.NaN, ratio: Number.POSITIVE_INFINITY, label: "ok" })).toBe("label:ok");
    expect(argsParam({ count: 2, on: true })).toBe("count:2;on:!true");
  });
});
