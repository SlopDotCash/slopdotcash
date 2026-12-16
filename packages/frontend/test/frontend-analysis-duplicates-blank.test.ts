// spec/security/cases.md, "A technical decision records the finding, duplicate identity and relatedness"
import { describe, expect, it } from "vitest";
import { duplicateCasesText } from "../src/screens/security/cases/AnalysisPanel.tsx";
describe("analysis duplicates blank", () => {
  it("blank duplicate case ids read as none found, not an empty list", () => {
    expect(duplicateCasesText(["", "  "])).toBe("None found");
    expect(duplicateCasesText([])).toBe("None found");
  });
  it("named duplicate cases read once each", () => {
    expect(duplicateCasesText(["case-1", " case-1 ", "case-2"])).toBe("case-1, case-2");
  });
});
