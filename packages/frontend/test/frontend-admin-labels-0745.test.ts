// spec/frontend/projectDrafts.md, "An administrator's manifest draft is cleared only after its exact submitted text was accepted or on discard"; spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { changeLabel } from "../src/screens/admin/editor.ts";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";

describe("admin labels", () => {
  it("names known fields and states, and keeps an unknown one as its own text", () => {
    expect(changeLabel("name")).toBe("Project name");
    expect(changeLabel("customField")).toBe("custom Field");
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("some-new-state")).toBe("some-new-state");
  });

  it("does not resolve an unknown label through Object.prototype", () => {
    for (const key of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(changeLabel(key)).toBe(key);
      expect(clearanceStateLabel(key)).toBe(key);
    }
  });
});
