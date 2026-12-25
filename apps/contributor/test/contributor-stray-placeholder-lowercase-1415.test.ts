import { describe, expect, it } from "vitest";
import { holdsStrayPlaceholder, strayPlaceholder, substitute } from "../src/render/renderText.ts";

const values = { skillName: "s", projectId: "p", repository: "o/r", integrationBranch: "b" };

describe("stray placeholder spelling reading", () => {
  it("refuses a placeholder opening recorded in lower case", () => {
    expect(strayPlaceholder("hi {{SLOP_SKILL_NAME}}")).toBe(false);
    expect(strayPlaceholder("hi {{SLOP_UNKNOWN}}")).toBe(true);
    expect(strayPlaceholder("hi {{slop_unknown}}")).toBe(true);
    expect(holdsStrayPlaceholder("hi {{Slop_Project_Id}}")).toBe(true);
    expect(substitute("hi {{slop_unknown}}", values).kind).toBe("refusedPlaceholder");
    expect(substitute("hi {{SLOP_SKILL_NAME}}", values)).toEqual({ kind: "substituted", text: "hi s" });
  });
});
