import { describe, expect, it } from "vitest";
import { admission } from "../../gen/admits.ts";
import { typeWalks } from "../../gen/types.ts";

const empty = { kind: "tup", fields: { fields: [] } };
const senderType = {
  kind: "sum",
  fields: {
    fields: [
      { fieldName: "Admin", fieldType: empty },
      { fieldName: "User", fieldType: empty },
    ],
  },
};
const types = typeWalks([{ name: "Sender", type: senderType }], "test");
const name = (n: string) => ({ kind: "name", name: n });
const int = (value: bigint) => ({ kind: "int", value });
const eq = (a: unknown, b: unknown) => ({ kind: "app", opcode: "eq", args: [a, b] });

describe("admission guard evaluation", () => {
  it("does not round Quint integers above 2^53 when reading a sender guard", () => {
    const guard = {
      name: "canHold",
      expr: {
        kind: "lambda",
        params: [{ name: "by" }],
        expr: {
          kind: "app",
          opcode: "or",
          args: [eq(name("by"), name("Admin")), eq(int(9007199254740993n), int(9007199254740992n))],
        },
      },
    };
    const result = admission(
      [{ name: "hold", params: [], guard: "canHold", guardParams: ["by"], emits: false }],
      { kind: "const", name: "Sender" },
      [guard],
      [],
      new Set(["Admin", "User"]),
      types,
    );
    expect(result?.steps).toEqual([{ name: "hold", admitted: ["Admin"], exact: true }]);
  });
});
