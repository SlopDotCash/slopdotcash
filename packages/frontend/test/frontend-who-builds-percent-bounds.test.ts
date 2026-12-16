// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { percentOfRatio } from "../src/screens/public/WhoBuilds.tsx";
describe("who builds percent bounds", () => {
  it("a ratio past the whole reads as the whole", () => {
    expect(percentOfRatio(1.5)).toBe("100%");
    expect(percentOfRatio(Number.NaN)).toBe("0%");
  });
  it("a ratio inside the whole still reads as itself", () => {
    expect(percentOfRatio(0)).toBe("0%");
    expect(percentOfRatio(0.004)).toBe("under 1%");
    expect(percentOfRatio(0.42)).toBe("42%");
    expect(percentOfRatio(1)).toBe("100%");
  });
});
