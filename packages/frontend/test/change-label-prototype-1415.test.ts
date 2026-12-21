import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";

describe("changeLabel", () => {
  it("spells out a field named like an Object.prototype member", () => {
    expect(changeLabel("toString")).toBe("to String");
    expect(changeLabel("constructor")).toBe("constructor");
    expect(changeLabel("hasOwnProperty")).toBe("has Own Property");
    expect(changeLabel("__proto__")).toBe("__proto__");
  });
  it("still labels known and ordinary unknown fields", () => {
    expect(changeLabel("name")).toBe("Project name");
    expect(changeLabel("customField")).toBe("custom Field");
  });
});
