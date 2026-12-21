// spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"
import { describe, expect, it } from "vitest";
import type { ShownProject } from "../src/screens/projects/project.schema.ts";
import { slopbotSettings } from "../src/screens/projects/summary.ts";

const project = (intakeCap: number): Pick<ShownProject, "status" | "record"> =>
  ({ status: "active", record: { slopbot: { intakeCap } } }) as unknown as Pick<ShownProject, "status" | "record">;

describe("slopbot settings", () => {
  it("reads an intake cap outside 1 to 500 as off", () => {
    expect(slopbotSettings(project(-5)).intakeCap).toBe(0);
    expect(slopbotSettings(project(501)).intakeCap).toBe(0);
  });
  it("keeps a cap inside the range", () => {
    expect(slopbotSettings(project(5)).intakeCap).toBe(5);
    expect(slopbotSettings(project(500)).intakeCap).toBe(500);
  });
});
