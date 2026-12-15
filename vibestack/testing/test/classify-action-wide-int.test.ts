import { describe, expect, it } from "vitest";
import { classify } from "../../gen/classify.ts";

const stateType = { kind: "rec" };
const sigs: Record<string, unknown> = {
  go: { params: [{ name: "state", type: stateType }], result: stateType },
  refinesOther: { params: [{ name: "state", type: stateType }], result: stateType },
  refinesActionOther: { params: [{ name: "via", type: { kind: "str" } }], result: { kind: "str" } },
};
const targetFor = (left: bigint, right: bigint) => {
  const body = {
    kind: "app", opcode: "ite",
    args: [
      { kind: "app", opcode: "eq", args: [{ kind: "int", value: left }, { kind: "int", value: right }] },
      { kind: "str", value: "mapped" },
      { kind: "name", name: "via" },
    ],
  };
  const roles = classify(
    [{ name: "go" }, { name: "refinesOther" }, { name: "refinesActionOther", expr: { expr: body } }] as never,
    stateType as never,
    ((d: { name: string }) => sigs[d.name]) as never,
    { shape: (t: { kind: string }) => t.kind, resolve: (t: unknown) => t, fields: () => [], holdsSet: () => false } as never,
    [{
      alias: "Other", module: "./other", stateType,
      transitions: ["go", "mapped"].map((name) => ({ name, params: [], guard: undefined, guardParams: [], emits: false })),
    }] as never,
  );
  return roles.refines?.actionMap?.get("go");
};

describe("classify action mapping", () => {
  it("an action mapping comparing wide integers tells neighbouring values apart", () => {
    expect(targetFor(9007199254740993n, 9007199254740992n)).toBe("go");
    expect(targetFor(9007199254740993n, 9007199254740993n)).toBe("mapped");
  });
});
