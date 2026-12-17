import { describe, expect, it } from "vitest";
import { buildStageArgs } from "../src/page/componentsModel.ts";

describe("buildStageArgs", () => {
  it("keeps the live sim state over a stale model-prop edit", () => {
    const target = {
      model: { module: "counter", state: "count" },
      props: [{ name: "count", kind: "object" }],
      stories: [{ kind: "model", args: { count: { n: 0 } } }],
    } as never;
    expect(buildStageArgs(target, undefined, { n: 2 }, { count: "stale", label: "x" })).toEqual({ count: { n: 2 }, label: "x" });
  });
});
