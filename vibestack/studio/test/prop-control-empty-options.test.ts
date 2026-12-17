import { describe, expect, it } from "vitest";
import { hasInteractiveControl } from "../src/page/Components.tsx";

describe("hasInteractiveControl", () => {
  it("does not call an empty options list a control", () => {
    expect(hasInteractiveControl({ name: "mode", kind: "enum", options: [] } as never)).toBe(false);
    expect(hasInteractiveControl({ name: "mode", kind: "enum", options: ["a"] } as never)).toBe(true);
  });
});
