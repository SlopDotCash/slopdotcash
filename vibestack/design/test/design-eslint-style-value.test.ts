import { describe, expect, it } from "vitest";
import { designSystem } from "../eslint.ts";
import type { Tokens } from "../tokens.ts";

// The rule under test is the second flat-config entry; drive it with a fake context.
const tokens = {
  color: { light: {}, dark: {} }, rounded: {}, shadow: {}, font: {}, dropShadow: {},
  text: {}, weight: {}, leading: {}, tracking: {}, z: {},
} as unknown as Tokens;
const config = designSystem({ tailwind: {}, tokens, entryPoint: "theme.css" }) as any[];
const rule = config[1].plugins["design-system"].rules["no-literal-colors"];

const reports = (value: string, keyName: string | undefined) => {
  const found: unknown[] = [];
  const visitor = rule.create({
    sourceCode: { getAllComments: () => [] },
    report: (problem: unknown) => found.push(problem),
  });
  // <div style={{ [keyName]: value }} /> or, without a key, <div style={value} />
  const attribute = { type: "JSXAttribute", name: { name: "style" } };
  const parent = keyName === undefined ? attribute
    : { type: "Property", key: { name: keyName }, parent: { type: "ObjectExpression", parent: { type: "JSXExpressionContainer", parent: attribute } } };
  visitor.Literal({ type: "Literal", value, parent });
  return found.length;
};

describe("no-literal-colors", () => {
  it("does not report a color name that is no color in a style value", () => {
    expect(reports("Red Hat Display, sans-serif", "fontFamily")).toBe(0);
    expect(reports('"red blue"', "gridTemplateAreas")).toBe(0);
    expect(reports("url(red.png)", "backgroundImage")).toBe(0);
    expect(reports("url(#fff)", "backgroundImage")).toBe(0);
  });

  it("still reports literal colors", () => {
    expect(reports("red", "color")).toBe(1);
    expect(reports("linear-gradient(red, blue)", "backgroundImage")).toBe(1);
    expect(reports("url(red.png) red", "background")).toBe(1);
    expect(reports("red", "--brand")).toBe(1);
    expect(reports("color: red", undefined)).toBe(1);
  });
});
