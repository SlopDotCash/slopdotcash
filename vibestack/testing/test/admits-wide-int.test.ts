import { describe, expect, it } from "vitest";
import { admission } from "../../gen/admits.ts";

const types = {
  resolve: () => ({ kind: "sum" }),
  fields: () => [{ fieldName: "Admin" }, { fieldName: "Guest" }],
  tagged: () => false,
} as Parameters<typeof admission>[5];

const admittedFor = (left: bigint, right: bigint) =>
  admission(
    [{ name: "go", params: [], guard: "canGo", guardParams: ["by"], emits: false }],
    { kind: "const", name: "Sender" },
    [
      {
        name: "canGo",
        expr: {
          kind: "lambda",
          params: [{ name: "state" }, { name: "by" }],
          expr: {
            kind: "app",
            opcode: "eq",
            args: [
              { kind: "name", name: "by" },
              {
                kind: "app",
                opcode: "ite",
                args: [
                  {
                    kind: "app",
                    opcode: "eq",
                    args: [
                      { kind: "int", value: left },
                      { kind: "int", value: right },
                    ],
                  },
                  { kind: "name", name: "Admin" },
                  { kind: "name", name: "Guest" },
                ],
              },
            ],
          },
        },
      },
    ],
    [],
    new Set(["Admin", "Guest"]),
    types,
  );

describe("admission", () => {
  it("tells neighbouring wide integers in a sender guard apart", () => {
    expect(admittedFor(9007199254740993n, 9007199254740992n)).toEqual({
      senders: ["Admin", "Guest"],
      steps: [{ name: "go", admitted: ["Guest"], exact: true }],
    });
  });

  it("still reads equal wide integers as equal", () => {
    expect(admittedFor(9007199254740993n, 9007199254740993n)?.steps[0]?.admitted).toEqual(["Admin"]);
  });
});
