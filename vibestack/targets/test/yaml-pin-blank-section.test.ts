import { describe, expect, it } from "vitest";
import { addYamlPin } from "../../upgrade.ts";

describe("addYamlPin", () => {
  it("uses the existing entry indent when the overrides block starts with a blank line", () => {
    expect(addYamlPin("overrides:\n\n    existing: 1.0.0\n", "overrides", "added", "2.0.0"))
      .toBe("overrides:\n\n    existing: 1.0.0\n    added: 2.0.0\n");
  });

  it("uses the existing entry indent when the block starts with a comment", () => {
    expect(addYamlPin("overrides:\n# pinned for the workspace\n    existing: 1.0.0\n", "overrides", "added", "2.0.0"))
      .toBe("overrides:\n# pinned for the workspace\n    existing: 1.0.0\n    added: 2.0.0\n");
  });

  it("keeps ordinary and empty-section behaviour", () => {
    expect(addYamlPin("overrides:\n  existing: 1.0.0\n", "overrides", "added", "2.0.0"))
      .toBe("overrides:\n  existing: 1.0.0\n  added: 2.0.0\n");
    expect(addYamlPin("overrides:\n\npackages:\n  - apps/*\n", "overrides", "added", "2.0.0"))
      .toBe("overrides:\n  added: 2.0.0\n\npackages:\n  - apps/*\n");
    expect(addYamlPin("overrides:\n  added: 1.0.0\n", "overrides", "added", "2.0.0"))
      .toBe("overrides:\n  added: 1.0.0\n");
  });
});
