import { describe, expect, it } from "vitest";
import { evaluateGuardClause } from "../src/page/StateGraph.tsx";

describe("evaluateGuardClause", () => {
  it("a decimal bound is evaluated, not left unknown", () => {
    expect(evaluateGuardClause("o.ratio > 1.5", { ratio: 2 }, undefined, undefined).status).toBe("ok");
    expect(evaluateGuardClause("o.ratio == 1.5", { ratio: 1.5 }, undefined, undefined).status).toBe("ok");
    expect(evaluateGuardClause("o.count > 1", { count: 0 }, undefined, undefined).status).toBe("bad");
  });
});
