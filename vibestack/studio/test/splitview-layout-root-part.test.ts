import { describe, expect, it } from "vitest";
import { pickLayoutRoot } from "../src/page/SplitView.tsx";

describe("pickLayoutRoot", () => {
  it("does not pick a part as the layout root when a root exists", () => {
    const part = { id: "part", name: "Part", part: "Root", model: { spec: "spec/a.md" }, stories: [] };
    const root = { id: "root", name: "Root", children: ["Part"], model: { spec: "spec/b.md" }, stories: [] };
    const index = { components: [part, root] } as never;
    const hierarchy = { byId: new Map(), byName: new Map(), parentOf: new Map([["Part", root]]), partsOf: new Map() } as never;
    expect(pickLayoutRoot({ file: "spec/a.md" } as never, index, hierarchy)).toBe(root);
  });
});
