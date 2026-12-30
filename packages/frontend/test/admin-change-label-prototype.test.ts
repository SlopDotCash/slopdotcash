// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";

describe("admin change label", () => {
  it("labels known fields and humanises unknown ones", () => {
    expect(changeLabel("name")).toBe("Project name");
    expect(changeLabel("listingTier")).toBe("Discovery placement");
    expect(changeLabel("someNewField")).toBe("some New Field");
  });

  it("does not resolve an unknown field through Object.prototype", () => {
    expect(changeLabel("toString")).toBe("to String");
    expect(changeLabel("constructor")).toBe("constructor");
    expect(changeLabel("hasOwnProperty")).toBe("has Own Property");
    expect(changeLabel("__proto__")).toBe("__proto__");
  });
});
