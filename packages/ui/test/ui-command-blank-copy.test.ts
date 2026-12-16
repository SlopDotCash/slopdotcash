import { describe, expect, it } from "vitest";
import { commandValueOf } from "../src/components/CommandBlock.tsx";
describe("command value", () => {
  it("a blank command offers no copy", () => {
    expect(commandValueOf("")).toBeUndefined();
    expect(commandValueOf("  ")).toBeUndefined();
  });
  it("a named command stands as given", () => {
    expect(commandValueOf("npx slop")).toBe("npx slop");
  });
});
