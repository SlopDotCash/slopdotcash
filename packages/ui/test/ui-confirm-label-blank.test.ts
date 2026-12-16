import { describe, expect, it } from "vitest";
import { actionLabelOf } from "../src/components/ConfirmDialog.tsx";
describe("action label", () => {
  it("a blank label still names its action", () => {
    expect(actionLabelOf("", "Confirm")).toBe("Confirm");
    expect(actionLabelOf("  ", "Cancel")).toBe("Cancel");
  });
  it("a named label stands", () => {
    expect(actionLabelOf("Delete", "Confirm")).toBe("Delete");
  });
});
