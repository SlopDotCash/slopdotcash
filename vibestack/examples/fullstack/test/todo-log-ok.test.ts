import { describe, expect, it, vi } from "vitest";

vi.mock("../gen/server.ts", () => ({ parseState: (raw: unknown) => raw }));

import { CorruptStateError, parseTodoSqlStrict } from "../deploy/lib.ts";

const meta = { version: 1, todos: "[]" };
const row = (ok: number) => ({ client: "a", seq: 1, op: "{}", ok });

describe("parseTodoSqlStrict", () => {
  it("rejects a persisted ok value that is neither 0 nor 1", () => {
    expect(() => parseTodoSqlStrict(meta, [row(2)])).toThrow(CorruptStateError);
    expect(() => parseTodoSqlStrict(meta, [row(-1)])).toThrow(CorruptStateError);
  });
  it("still maps 0 and 1 to booleans", () => {
    expect(parseTodoSqlStrict(meta, [row(0), row(1)])).toMatchObject({ log: [{ ok: false }, { ok: true }] });
  });
});
