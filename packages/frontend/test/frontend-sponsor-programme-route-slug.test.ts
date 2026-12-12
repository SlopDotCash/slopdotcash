import { expect, it } from "vitest";
import { extraRouteOf } from "../src/app/extraRouteHead.ts";

it('opens a sponsor programme route naming a programme slug (spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier")', () => {
  expect(extraRouteOf("/sponsor-programmes/sp-1234abcd")).toEqual({ kind: "SponsorProgrammes", programmeId: "sp-1234abcd" });
  expect(extraRouteOf(`/sponsor-programmes/${"a".repeat(64)}`)).toEqual({ kind: "SponsorProgrammes", programmeId: "a".repeat(64) });
});

it('does not open a sponsor programme route naming no programme slug (spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier")', () => {
  for (const id of ["A", "abc", "-abcd", "abcd-", "ab_cd", "Abcd", "a".repeat(65)]) {
    expect(extraRouteOf(`/sponsor-programmes/${id}`)).toBeUndefined();
  }
});
