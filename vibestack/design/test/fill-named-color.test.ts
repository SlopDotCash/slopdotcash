import { describe, expect, it } from "vitest";
import { noLiteralColors } from "../eslint.ts";

const reports = (attribute: string, value: string) => {
  const found: object[] = [];
  const rule = noLiteralColors.create({ sourceCode: { getAllComments: () => [] }, report: (problem) => found.push(problem) });
  rule.Literal({ type: "Literal", value, parent: { type: "JSXAttribute", name: { name: attribute } } });
  return found;
};

describe("no-literal-colors", () => {
  it("reports a named color in a fill or stroke attribute", () => {
    expect(reports("fill", "red")).toHaveLength(1);
    expect(reports("stroke", "blue")).toHaveLength(1);
  });
  it("still allows tokens and non-color attributes", () => {
    expect(reports("fill", "var(--primary)")).toHaveLength(0);
    expect(reports("title", "red")).toHaveLength(0);
    expect(reports("fill", "#fff")).toHaveLength(1);
  });
});
