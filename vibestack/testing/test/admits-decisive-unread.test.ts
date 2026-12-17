import { describe, expect, it } from "vitest";
import { admission } from "../../gen/admits.ts";

const name = (n: string) => ({ kind: "name", name: n });
const app = (opcode: string, args: unknown[]) => ({ kind: "app", opcode, args });
const by = name("by");
const unread = app("mystery", [by]);
const types = {
  resolve: (t: unknown) => t,
  fields: () => [{ fieldName: "Admin" }, { fieldName: "User" }],
  tagged: () => false,
} as never;
const table = (expr: unknown) => admission(
  [{ name: "act", params: [], guard: "canAct", guardParams: ["by"], emits: false }] as never,
  { kind: "sum" } as never,
  [{ name: "canAct", expr: { kind: "lambda", params: [{ name: "by" }], expr } }] as never,
  [], new Set(["Admin", "User"]), types,
);

describe("admission decisive unread branches", () => {
  it("lets a decisive branch settle a nested unread condition", () => {
    const expr = app("or", [app("and", [unread, app("neq", [by, name("Admin")])]), app("eq", [by, name("User")])]);
    expect(table(expr)?.steps[0]).toEqual({ name: "act", admitted: ["User"], exact: true });
  });
  it("keeps a genuinely unread sender inexact", () => {
    const expr = app("or", [unread, app("eq", [by, name("Admin")])]);
    expect(table(expr)?.steps[0]).toEqual({ name: "act", admitted: ["Admin"], exact: false });
  });
});
