import { describe, expect, it } from "vitest";
import { boatTypesToTry } from "../../remote/boat.ts";

describe("boatTypesToTry", () => {
  it("does not try a type larger than the preferred cap", () => {
    expect(boatTypesToTry("small", ["large"])).toEqual([]);
    expect(boatTypesToTry("large", ["small", "default", "large"])).toEqual(["large", "default"]);
    expect(boatTypesToTry("xlarge", [])).toEqual(["xlarge", "large", "default"]);
  });
});
