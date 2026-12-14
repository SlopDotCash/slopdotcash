import { describe, expect, it } from "vitest";
import { typeWalks } from "../../gen/types.ts";

const rec = (fields: [string, unknown][]) => ({
  kind: "rec",
  fields: { fields: fields.map(([fieldName, fieldType]) => ({ fieldName, fieldType })) },
});
const tree = (name: string, value: unknown = { kind: "int" }) => ({
  name,
  base: name,
  module: "tree",
  type: rec([
    ["next", { kind: "const", name }],
    ["tags", { kind: "set", elem: { kind: "str" } }],
    ["value", value],
  ]),
});

describe("typeWalks on a recursive type", () => {
  it("gives it a finite shape and still sees the set it holds", () => {
    const types = typeWalks([tree("Tree")] as never, "tree");
    expect(types.shape({ kind: "const", name: "Tree" })).toBe("{next:^1,tags:(str),value:int}");
    expect(types.holdsSet({ kind: "const", name: "Tree" })).toBe(true);
  });

  it("shapes two recursive types of one structure alike, and a different one otherwise", () => {
    const types = typeWalks([tree("Tree"), tree("Other"), tree("Named", { kind: "str" })] as never, "tree");
    expect(types.shape({ kind: "const", name: "Other" })).toBe(types.shape({ kind: "const", name: "Tree" }));
    expect(types.shape({ kind: "const", name: "Named" })).not.toBe(types.shape({ kind: "const", name: "Tree" }));
  });

  it("shapes a plain record as before", () => {
    const point = { name: "Point", base: "Point", module: "tree", type: rec([["x", { kind: "int" }], ["y", { kind: "int" }]]) };
    const types = typeWalks([point] as never, "tree");
    expect(types.shape({ kind: "const", name: "Point" })).toBe("{x:int,y:int}");
    expect(types.holdsSet({ kind: "const", name: "Point" })).toBe(false);
  });
});
