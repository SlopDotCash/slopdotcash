import { describe, expect, it } from "vitest";
import { extractShape } from "../verify.ts";

describe("extractShape unix timestamps", () => {
  it("does not call a field a timestamp for an at inside its name", () => {
    const shape = extractShape({ latitude: 1_700_000_000, data: 1_700_000_000, format: 1_700_000_000 });
    expect(shape).toEqual({
      kind: "object",
      fields: { data: { kind: "number" }, format: { kind: "number" }, latitude: { kind: "number" } },
    });
  });

  it("still calls a time field a timestamp", () => {
    const shape = extractShape({ createdAt: 1_700_000_000, updated_at: 1_700_000_000, at: 1_700_000_000 });
    expect(shape).toEqual({
      kind: "object",
      fields: {
        at: { kind: "number", volatile: "unix-timestamp" },
        createdAt: { kind: "number", volatile: "unix-timestamp" },
        updated_at: { kind: "number", volatile: "unix-timestamp" },
      },
    });
  });
});
