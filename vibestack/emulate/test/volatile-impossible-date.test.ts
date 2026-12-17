import { describe, expect, it } from "vitest";
import { extractShape } from "../verify.ts";

describe("extractShape volatile dates", () => {
  it("does not treat an impossible calendar date as volatile", () => {
    expect(extractShape({ at: "2026-02-30T10:00:00Z" })).toEqual({
      kind: "object",
      fields: { at: { kind: "string" } },
    });
    expect(extractShape({ at: "2026-13-01T10:00:00Z" })).toEqual({
      kind: "object",
      fields: { at: { kind: "string" } },
    });
  });
  it("still treats a real timestamp as volatile", () => {
    expect(extractShape({ at: "2024-02-29T10:00:00Z" })).toEqual({
      kind: "object",
      fields: { at: { kind: "string", volatile: "iso-date" } },
    });
  });
});
