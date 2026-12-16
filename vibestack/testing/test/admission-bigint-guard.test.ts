import { describe, expect, it } from "vitest";
import { admission } from "../../gen/admits.ts";

const name = (n: string) => ({ kind: "name", name: n });
const int = (value: bigint) => ({ kind: "int", value });
const eq = (a: unknown, b: unknown) => ({ kind: "app", opcode: "eq", args: [a, b] });
const rank = {
  name: "rank",
  expr: { kind: "lambda", params: [{ name: "p" }], expr: {
    kind: "app", opcode: "ite",
    args: [eq(name("p"), name("Admin")), int(9007199254740993n), int(0n)],
  } },
};
const types = {
  resolve: (t: unknown) => t,
  fields: () => [{ fieldName: "Admin" }, { fieldName: "User" }],
  tagged: () => false,
};
const table = (against: bigint) => admission(
  [{ name: "go", guard: "canGo", guardParams: ["by"] }] as never,
  { kind: "sum" } as never,
  [rank, {
    name: "canGo",
    expr: { kind: "lambda", params: [{ name: "s" }, { name: "by" }],
      expr: eq({ kind: "app", opcode: "rank", args: [name("by")] }, int(against)) },
  }] as never,
  [],
  new Set(["Admin", "User"]),
  types as never,
);

describe("admission", () => {
  it("tells two guard integers past 2^53 apart", () => {
    expect(table(9007199254740992n)?.steps).toEqual([{ name: "go", admitted: [], exact: true }]);
    expect(table(9007199254740993n)?.steps).toEqual([{ name: "go", admitted: ["Admin"], exact: true }]);
  });
});
