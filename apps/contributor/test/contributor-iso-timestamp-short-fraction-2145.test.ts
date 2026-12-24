// spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"
import { describe, expect, it } from "vitest";
import { validIsoTimestamp } from "../src/runs/validation.ts";

describe("an ISO timestamp with a short fractional second", () => {
  it("still validates", () => {
    expect(validIsoTimestamp("2026-12-24T12:00:00.5Z")).toBe(true);
    expect(validIsoTimestamp("2026-12-24T12:00:00.05Z")).toBe(true);
  });

  it("still validates the ordinary spellings and refuses unreal or overlong ones", () => {
    expect(validIsoTimestamp("2026-12-24T12:00:00.500Z")).toBe(true);
    expect(validIsoTimestamp("2026-12-24T12:00:00Z")).toBe(true);
    expect(validIsoTimestamp("2026-02-30T12:00:00.5Z")).toBe(false);
    expect(validIsoTimestamp("2026-12-24T12:00:00.1234Z")).toBe(false);
  });
});
