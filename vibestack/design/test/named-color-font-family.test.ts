import { describe, expect, it } from "vitest";
import { designSystem } from "../eslint.ts";

const tokens = {
  color: { light: {}, dark: {} }, rounded: {}, shadow: {}, font: {}, dropShadow: {},
  text: {}, weight: {}, leading: {}, tracking: {}, z: {},
} as never;

function reportsFor(key: string, value: string) {
  const reports: unknown[] = [];
  const config = designSystem({ tailwind: {}, tokens, entryPoint: "theme.css" }) as any[];
  const rule = config[1].plugins["design-system"].rules["no-literal-colors"];
  const visitor = rule.create({ sourceCode: { getAllComments: () => [] }, report: (r: unknown) => reports.push(r) });
  const attribute = { type: "JSXAttribute", name: { name: "style" } };
  const property = { type: "Property", key: { name: key }, parent: { type: "ObjectExpression", parent: { type: "JSXExpressionContainer", parent: attribute } } };
  visitor.Literal({ type: "Literal", value, parent: property });
  return reports;
}

describe("no-literal-colors in a style object", () => {
  it("a named color word in a font family is not a literal color", () => {
    expect(reportsFor("fontFamily", "Red Hat Display")).toEqual([]);
    expect(reportsFor("content", "blue moon")).toEqual([]);
  });

  it("a named color in a color property still reports", () => {
    expect(reportsFor("color", "red")).toHaveLength(1);
    expect(reportsFor("backgroundColor", "blue")).toHaveLength(1);
  });
});
