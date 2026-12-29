// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"
import { describe, expect, it } from "vitest";
import { loadedForSegment } from "../src/screens/funding/pool/loadedRevision.ts";

describe("fund pool loaded revision", () => {
  it("never shows the previous project's revision on another project's fund route", () => {
    const loaded = { segment: "project-a", value: { projectId: "a", revision: 3 } };
    expect(loadedForSegment("project-b", loaded, undefined)).toBeUndefined();
    expect(loadedForSegment("project-b", loaded, { projectId: "b", revision: 1 })).toEqual({ projectId: "b", revision: 1 });
  });

  it("keeps the loaded revision on its own route and falls back when nothing is loaded", () => {
    const loaded = { segment: "project-a", value: { projectId: "a", revision: 3 } };
    expect(loadedForSegment("project-a", loaded, { projectId: "a", revision: 2 })).toEqual({ projectId: "a", revision: 3 });
    expect(loadedForSegment("project-a", undefined, undefined)).toBeUndefined();
  });
});
