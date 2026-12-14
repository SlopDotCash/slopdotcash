// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, test } from "vitest";
import { validIsoTimestamp } from "../src/runs/validation.ts";

const citation = `spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"`;

describe("validIsoTimestamp", () => {
  test(`reads a run timestamp at zero offset (${citation})`, () => {
    expect(["2026-01-02T03:04:05Z", "2026-01-02T03:04:05.120Z", "2026-01-02T03:04:05+00:00", "2026-01-02T03:04:05.120000Z", "2026-01-02T03:04:05+01:00", "2026-01-02T03:04:05.1234Z", "2026-02-30T03:04:05Z", "2026-01-02", 42].map((value) => validIsoTimestamp(value))).toEqual([true, true, true, true, false, false, false, false, false]);
  });
});
