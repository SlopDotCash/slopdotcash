import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";

describe("changeLabel", () => {
  it("labels a manifest field named like an Object prototype member as text", () => {
    expect(changeLabel("toString")).toBe("to String");
    expect(changeLabel("constructor")).toBe("constructor");
    expect(changeLabel("hasOwnProperty")).toBe("has Own Property");
  });

  it("keeps known and unknown field labels", () => {
    expect(changeLabel("name")).toBe("Project name");
    expect(changeLabel("customField")).toBe("custom Field");
  });
});
