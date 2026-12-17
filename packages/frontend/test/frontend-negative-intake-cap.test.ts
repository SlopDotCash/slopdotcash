import { describe, expect, it } from "vitest";
import { slopbotSettings } from "../src/screens/projects/summary.ts";
describe("negative intake cap", () => {
  it("a negative intake cap reads as no cap", () => {
    const project = (intakeCap: number) => ({ status: "active", record: { slopbot: { intakeCap } } }) as never;
    expect(slopbotSettings(project(-5)).intakeCap).toBe(0);
    expect(slopbotSettings(project(7)).intakeCap).toBe(7);
    expect(slopbotSettings(project(0)).intakeCap).toBe(0);
  });
});
