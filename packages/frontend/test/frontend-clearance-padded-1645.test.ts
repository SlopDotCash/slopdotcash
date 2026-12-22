// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { describe, expect, it } from "vitest";
import { clearanceFor } from "../src/screens/projects/history.ts";

describe("clearance recording spelling", () => {
  it("clears a padded status the same as an ordinary one", () => {
    expect(clearanceFor(" Current " as never, true)).toBe("ready");
    expect(clearanceFor("stale" as never, false)).toBe("blocked");
    expect(clearanceFor(" Empty " as never, true)).toBe("ready");
    expect(clearanceFor(" Loading " as never, true)).toBe("loading");
    expect(clearanceFor("idle" as never, false)).toBe("loading");
    expect(clearanceFor(" Denied " as never, true)).toBe("error");
    expect(clearanceFor(" weird " as never, true)).toBe("error");
    expect(clearanceFor(" " as never, true)).toBe("error");
  });
});
