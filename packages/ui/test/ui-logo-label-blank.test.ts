import { describe, expect, it } from "vitest";
import { logoLabelOf } from "../src/components/Logo.tsx";
describe("logo label", () => {
  it("a blank label still names the mark", () => {
    expect(logoLabelOf("")).toBe("Slop");
    expect(logoLabelOf("  ")).toBe("Slop");
  });
  it("a named label stands", () => {
    expect(logoLabelOf("slop.cash")).toBe("slop.cash");
  });
});
