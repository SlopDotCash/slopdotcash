// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { describe, expect, it } from "vitest";
import { loadedForSegment } from "../src/screens/setup/update/revision.ts";

const heading = "A private read belongs to the current account and navigation lifetime";
const projectA = { projectId: "a", revision: 3 };

describe("Manage page loaded revision", () => {
  it(`does not show the previous project's revision under another project's manage route (${heading})`, () => {
    expect(loadedForSegment("project-b", { segment: "project-a", value: projectA })).toBeUndefined();
  });

  it(`shows the loaded revision for its own manage route (${heading})`, () => {
    expect(loadedForSegment("project-a", { segment: "project-a", value: projectA })).toBe(projectA);
    expect(loadedForSegment("project-a", undefined)).toBeUndefined();
  });
});
