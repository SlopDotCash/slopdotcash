import { describe, expect, it } from "vitest";
import { tsApi } from "../../util.ts";
import { jsxChildren } from "../analyze.ts";

describe("jsxChildren", () => {
  it("keeps a namespaced Fragment component but not React.Fragment", () => {
    const ts = tsApi();
    const file = ts.createSourceFile("Card.tsx", "export function Card() { return <div><UI.Fragment /><React.Fragment /><Chip /></div>; }", ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const decl = file.statements[0]!;
    expect(jsxChildren(ts, decl, "Card")).toEqual(["Chip", "UI.Fragment"]);
  });
});
