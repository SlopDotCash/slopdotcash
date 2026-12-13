import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";

describe("changeLabel", () => {
  it("labels a manifest field named like an Object prototype member as text (spec/frontend/projectDrafts.md, \"An administrator's manifest draft is cleared only after its exact submitted text was accepted or on discard\")", () => {
    expect(changeLabel("toString")).toBe("to String");
    expect(changeLabel("constructor")).toBe("constructor");
    expect(changeLabel("hasOwnProperty")).toBe("has Own Property");
  });

  it("keeps known and unknown field labels (spec/frontend/projectDrafts.md, \"An administrator's manifest draft is cleared only after its exact submitted text was accepted or on discard\")", () => {
    expect(changeLabel("name")).toBe("Project name");
    expect(changeLabel("customField")).toBe("custom Field");
  });
});
