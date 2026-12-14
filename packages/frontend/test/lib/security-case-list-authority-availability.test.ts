import { expect, it } from "vitest";
import { caseListOf } from "../../src/screens/security/cases/case.schema.ts";

const listOf = (fields: Record<string, unknown> = {}) => ({ viewer: { githubId: "583231", githubLogin: "hubot" }, programs: [{ projectId: "slopdotcash", roles: ["security-maintainer"] }], cases: [], authorityUnavailable: false, ...fields });

it('reads a security case where a security case list carries its authority availability (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseListOf(listOf())).toBeDefined();
  expect(caseListOf(listOf({ authorityUnavailable: true }))).toBeDefined();
});

it('refuses a security case where a security case list carries its authority availability does not hold (spec/security/cases.md, "Authority snapshots advance and triager membership is audited at the next revision")', () => {
  expect(caseListOf(listOf({ authorityUnavailable: undefined }))).toBeUndefined();
});
