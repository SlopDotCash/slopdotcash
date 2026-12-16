import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProgramFunding } from "../../src/screens/security/program/terms.schema.ts";

const decode = Schema.decodeUnknownResult(ProgramFunding);
const funding = (evidence: string, verifiedAt: string) => ({
  state: "verified-available", evidence, verifiedAt,
});
const bad = ["", " ", " named", "named "];

it("reads verified program funding naming its evidence and verification time", () => {
  expect(Result.isSuccess(decode(funding("vault-snapshot-1", "2026-12-16T00:00:00.000Z")))).toBe(true);
  expect(Result.isSuccess(decode({ state: "pledged" }))).toBe(true);
});
it("refuses verified program funding naming no evidence or verification time, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(funding(value, "2026-12-16T00:00:00.000Z")))).toBe(false);
    expect(Result.isSuccess(decode(funding("vault-snapshot-1", value)))).toBe(false);
  }
});
