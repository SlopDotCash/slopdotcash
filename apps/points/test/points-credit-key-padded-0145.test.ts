// spec/points/journal.md, "One current accepted unit is credited once with its whole value"
import { describe, expect, it } from "vitest";
import { admits, conflicts, sameActorUnit } from "../src/score/standing.ts";

const key = { actor: "actor-1", project: "project-1", month: "2026-12", unit: "unit-1", source: "pull-1", merged: true };

describe("credit key recording spelling", () => {
  it("conflicts a padded credited unit with itself like an ordinary one", () => {
    const padded = { actor: " actor-1 ", project: " project-1 ", month: " 2026-12 ", unit: " unit-1 ", source: " pull-1 ", merged: true };
    expect(sameActorUnit(key, padded)).toBe(true);
    expect(conflicts(key, padded)).toBe(true);
    expect(admits([key], padded)).toBe(false);
  });

  it("still reads an ordinary credit key as before", () => {
    expect(sameActorUnit(key, key)).toBe(true);
    expect(conflicts(key, { ...key, actor: "actor-2", unit: "unit-2", source: "pull-2" })).toBe(false);
    expect(admits([key], { ...key, actor: "actor-2", unit: "unit-2", source: "pull-2" })).toBe(true);
  });
});
