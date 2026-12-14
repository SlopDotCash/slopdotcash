// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { classifyRevisionChanges } from "../src/projects/owner/classify.ts";

describe("revision change classification", () => {
  it("classifies each changed revision field once", () => {
    expect(classifyRevisionChanges(["name", "name", "reward", "reward", "status"], false)).toEqual({
      presentation: ["name"],
      executable: [],
      financial: ["reward"],
      restricted: ["status"],
    });
    expect(classifyRevisionChanges(["name", "reward"], false).presentation).toEqual(["name"]);
  });
});
