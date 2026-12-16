import { describe, expect, it } from "vitest";
import { closeLabelOf } from "../src/components/Dialog.tsx";
describe("close label", () => {
  it("a blank label still names the close", () => {
    expect(closeLabelOf("")).toBe("Close");
    expect(closeLabelOf("  ")).toBe("Close");
  });
  it("a named label stands", () => {
    expect(closeLabelOf("Dismiss")).toBe("Dismiss");
  });
});
