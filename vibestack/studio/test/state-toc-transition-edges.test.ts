import { describe, expect, it } from "vitest";
import { transitionsOf } from "../src/page/Rail.tsx";

describe("transitionsOf", () => {
  it("keeps same-named transitions between different states", () => {
    const edges = [
      { id: "1", name: "go", from: "A", to: "B" },
      { id: "2", name: "go", from: "B", to: "C" },
      { id: "3", name: "go", from: "A", to: "B" },
    ];
    expect(transitionsOf(edges).map((e) => e.id)).toEqual(["1", "2"]);
  });
});
