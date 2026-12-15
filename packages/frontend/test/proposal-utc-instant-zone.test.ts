// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { describe, expect, it } from "vitest";
import { parseUtcInstant } from "../src/screens/setup/proposal/form.ts";

describe("parseUtcInstant zone handling", () => {
  it.each([
    "2027-06-01 00:00",
    "2027-06-01 00:00:00",
    "June 1, 2027",
    "06/01/2027",
  ])("rejects the non-ISO value %j instead of reading it in the browser's local zone", (value) => {
    expect(parseUtcInstant(value)).toBeUndefined();
  });

  it.each([
    ["2027-06-01T00:00", "2027-06-01T00:00:00.000Z"],
    ["2027-06-01T00:00:30", "2027-06-01T00:00:30.000Z"],
    ["2027-06-01T00:00:30.500", "2027-06-01T00:00:30.500Z"],
    ["2027-06-01T00:00:00.000Z", "2027-06-01T00:00:00.000Z"],
    ["2027-06-01T07:00:00+07:00", "2027-06-01T00:00:00.000Z"],
    ["2027-06-01", "2027-06-01T00:00:00.000Z"],
  ])("keeps the UTC instant %j", (value, expected) => {
    expect(parseUtcInstant(value)).toBe(expected);
  });
});
