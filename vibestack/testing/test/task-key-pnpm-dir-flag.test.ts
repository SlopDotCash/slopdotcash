import { describe, expect, it } from "vitest";
import { taskKey } from "../../memory.ts";

describe("taskKey", () => {
  it("the value of a pnpm flag before the script is not the script", () => {
    const place = { repo: "/w", within: "." };
    expect(taskKey(place, ["node", "pnpm", "--dir", "packages/foo", "build"])).toBe("/w:.#build");
    expect(taskKey(place, ["node", "pnpm", "run", "test"])).toBe("/w:.#test");
    expect(taskKey(place, ["node", "pnpm", "--silent", "lint"])).toBe("/w:.#lint");
  });
});
