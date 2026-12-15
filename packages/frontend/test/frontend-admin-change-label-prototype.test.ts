// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";

describe("admin change labels", () => {
  it("labels a known field from the table", () => {
    expect(changeLabel("name")).toBe("Project name");
  });

  it("spells out an unknown field", () => {
    expect(changeLabel("customField")).toBe("custom Field");
  });

  it("labels a field named like an Object.prototype member as itself", () => {
    expect(changeLabel("toString")).toBe("to String");
    expect(changeLabel("constructor")).toBe("constructor");
    expect(changeLabel("hasOwnProperty")).toBe("has Own Property");
    expect(changeLabel("__proto__")).toBe("__proto__");
  });
});
