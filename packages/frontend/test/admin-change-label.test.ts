// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";

describe("admin change labels", () => {
  it("labels known fields and humanises unknown ones", () => {
    expect(changeLabel("name")).toBe("Project name");
    expect(changeLabel("customField")).toBe("custom Field");
  });

  it("does not resolve inherited Object members as labels", () => {
    expect(changeLabel("constructor")).toBe("constructor");
    expect(changeLabel("__proto__")).toBe("__proto__");
    expect(changeLabel("toString")).toBe("toString");
    expect(changeLabel("hasOwnProperty")).toBe("has Own Property");
  });
});
