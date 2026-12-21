// spec/security/routineDecisions.md, "The pass reads only an unappealed undecided report once per case revision and mode"; spec/security/routineDecisions.md, "Two independent calls must agree before a close, and a plausible loss of funds closes nothing"
import { describe, expect, it } from "vitest";
import { routineMode } from "../src/routine/tables.ts";

describe("routine mode recording spelling", () => {
  it("reads a padded or differently-cased mode the same as an ordinary one", () => {
    expect(routineMode(" live ")).toBe("live");
    expect(routineMode("LIVE")).toBe("live");
    expect(routineMode(" Dry_Run ")).toBe("dry_run");
    expect(routineMode("live")).toBe("live");
  });

  it("still reads an unrecognized or missing mode as off", () => {
    expect(routineMode("paused")).toBe("off");
    expect(routineMode("")).toBe("off");
    expect(routineMode(undefined)).toBe("off");
  });
});
