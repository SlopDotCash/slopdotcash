// spec/security/routineDecisions.md, "The pass reads only an unappealed undecided report once per case revision and mode"
import { describe, expect, it } from "vitest";
import { routineMode } from "../src/routine/tables.ts";

const citation = `spec/security/routineDecisions.md, "The pass reads only an unappealed undecided report once per case revision and mode"`

describe("routineMode", () => {
  it(`reads the routine decision mode in any letter case (${citation})`, () => {
    expect(["dry_run", "Dry_Run", " LIVE ", "live", "off", "on", "", undefined].map((value) => routineMode(value))).toEqual(["dry_run", "dry_run", "live", "live", "off", "off", "off", "off"]);
  })
})
