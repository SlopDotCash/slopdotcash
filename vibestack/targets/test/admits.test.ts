import { describe, expect, it } from "vitest";
import { admission } from "../../gen/admits.ts";

const types = {
  resolve: () => ({ kind: "sum" }),
  fields: () => [{ fieldName: "Admin" }, { fieldName: "User" }],
  tagged: () => false,
} as never;

describe("admission guard evaluation", () => {
  it("does not read a guard through an int literal a Number cannot hold exactly", () => {
    // by == Admin implies 9007199254740993 == 9007199254740992: in Quint the implication holds only
    // for User, but Number() rounds both literals to the same value and would admit everyone, exactly.
    const guard = {
      name: "canGo",
      expr: {
        params: [{ name: "by" }],
        expr: {
          kind: "app", opcode: "implies",
          args: [
            { kind: "app", opcode: "eq", args: [{ kind: "name", name: "by" }, { kind: "name", name: "Admin" }] },
            { kind: "app", opcode: "eq", args: [{ kind: "int", value: "9007199254740993" }, { kind: "int", value: "9007199254740992" }] },
          ],
        },
      },
    };
    const table = admission(
      [{ name: "go", params: [], guard: "canGo", guardParams: ["by"], emits: false }] as never,
      { kind: "const", name: "Role" } as never,
      [guard] as never,
      [],
      new Set(["Admin", "User"]),
      types,
    );
    expect(table?.steps).toEqual([{ name: "go", admitted: ["Admin", "User"], exact: false }]);
  });
});
