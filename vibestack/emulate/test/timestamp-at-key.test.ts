import { describe, expect, it } from "vitest";
import { extractShape } from "../verify.ts";

const seconds = 1_700_000_000;

describe("extractShape timestamp keys", () => {
  it("does not mark ordinary at-containing keys volatile", () => {
    const shape = extractShape({ status: seconds, data: seconds, category: seconds, format: seconds });
    expect(shape).toMatchObject({ kind: "object", fields: {
      status: { kind: "number" }, data: { kind: "number" },
      category: { kind: "number" }, format: { kind: "number" },
    } });
    if (shape.kind === "object") {
      for (const field of Object.values(shape.fields)) expect(field).not.toHaveProperty("volatile");
    }
  });
  it("still marks real timestamp keys volatile", () => {
    const shape = extractShape({ created_at: seconds, updatedAt: seconds, at: seconds, ts: seconds, iat: seconds });
    if (shape.kind !== "object") throw new Error("expected object shape");
    for (const field of Object.values(shape.fields)) expect(field).toMatchObject({ kind: "number", volatile: "unix-timestamp" });
  });
});
