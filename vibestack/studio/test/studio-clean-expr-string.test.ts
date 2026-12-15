import { describe, expect, it } from "vitest";
import { cleanExpr } from "../src/page/StateGraph.tsx";

describe("cleanExpr", () => {
  it("a quoted value keeps its dots and spaces", () => {
    expect(cleanExpr('o.name == "a.b  c"')).toBe('name == "a.b  c"');
    expect(cleanExpr("not (o.status == Draft)")).toBe("status != Draft");
    expect(cleanExpr("o.count > 0")).toBe("count > 0");
  });
});
