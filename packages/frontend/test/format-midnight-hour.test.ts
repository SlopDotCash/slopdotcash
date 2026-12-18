import { expect, it } from "vitest";
import { formatDateTime } from "../src/app/format.ts";

it("a stored instant just after UTC midnight reads with hour 00, not 24", () => {
  const shown = formatDateTime("2026-12-19T00:05:00Z");
  expect(shown).toContain("00:05");
  expect(shown).not.toContain("24:05");
});
