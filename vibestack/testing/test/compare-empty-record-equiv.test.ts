import { describe, expect, it } from "vitest";
import { buildEquiv } from "../../compare.ts";

const model = (name: string) => ({
  name,
  ir: { types: { resolve: (t: unknown) => t, fields: () => [], tagged: () => false, named: () => undefined, typedef: () => undefined } },
}) as never;

describe("buildEquiv", () => {
  it("an empty record state is equivalent to itself, not an empty expression", () => {
    expect(buildEquiv("quint", "v1", "v2", model("v1"), { kind: "rec" } as never, model("v2"), { kind: "rec" } as never)).toBe("true");
    expect(buildEquiv("dafny", "v1", "v2", model("v1"), { kind: "rec" } as never, model("v2"), { kind: "rec" } as never)).toBe("true");
    expect(buildEquiv("quint", "v1", "v2", model("v1"), { kind: "int" } as never, model("v2"), { kind: "int" } as never)).toBe("(v1 == v2)");
  });
});
