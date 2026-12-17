import { describe, expect, it } from "vitest";
import { splitComponents } from "../src/page/componentsModel.ts";
import type { Component, ComponentIndex } from "../../stories/emit.ts";

const component = (name: string, children?: string[]): Component => ({
  id: name, name, package: "test", title: name, description: "",
  source: { file: `${name}.tsx`, line: 1 }, props: [], stories: [], children, diagnostics: [],
});
const index = (components: Component[]): ComponentIndex => ({ version: 1, components });

describe("splitComponents duplicate children", () => {
  it("does not count one child twice as a layout composition", () => {
    const dup = splitComponents(index([component("Button"), component("Card", ["Button", "Button"])]));
    expect(dup.layouts).toEqual([]);
    expect(dup.primitives.map((row) => row.component.name)).toContain("Card");
    const real = splitComponents(index([component("Button"), component("Icon"), component("Card", ["Button", "Icon"])]));
    expect(real.layouts.map((row) => row.component.name)).toEqual(["Card"]);
  });
});
