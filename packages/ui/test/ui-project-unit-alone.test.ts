import { describe, expect, it } from "vitest";
import { amountUnitOf } from "../src/components/ProjectCard.tsx";
describe("project amount unit", () => {
  it("a project amount unit without an amount reads as nothing", () => {
    expect(amountUnitOf(undefined, "/mo")).toBeUndefined();
    expect(amountUnitOf("", "/mo")).toBeUndefined();
    expect(amountUnitOf("$10", " ")).toBeUndefined();
  });
  it("a unit beside its amount stands as given", () => {
    expect(amountUnitOf("$10", "/mo")).toBe("/mo");
  });
});
