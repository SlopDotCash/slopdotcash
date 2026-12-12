import { expect, it } from "vitest";
import { parseStableDisplayToMinor } from "../src/screens/public/sponsorProgrammeAmounts.ts";

it('reads a sponsor amount typed with trailing zeros past the asset decimals (spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms")', () => {
  expect(parseStableDisplayToMinor("1.1000000")).toBe("1100000");
  expect(parseStableDisplayToMinor("5,000.0000000")).toBe("5000000000");
  expect(parseStableDisplayToMinor("0.0000010")).toBe("1");
});

it('still refuses a sponsor amount with a digit past the asset decimals (spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms")', () => {
  expect(parseStableDisplayToMinor("1.1000001")).toBeUndefined();
  expect(parseStableDisplayToMinor("0.0000001")).toBeUndefined();
  expect(parseStableDisplayToMinor("0.0000000")).toBeUndefined();
});
