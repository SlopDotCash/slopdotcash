import { describe, expect, it } from "vitest";
import { selectEmittableNativeModels } from "../swift.ts";

describe("selectEmittableNativeModels", () => {
  it("emits a needed model once when it is listed twice", () => {
    const ctx = {
      specs: [{ name: "foo" }],
      models: new Map([["foo", { ir: {} }]]),
      needed: ["foo", "foo"],
    } as unknown as Parameters<typeof selectEmittableNativeModels>[0];
    expect(selectEmittableNativeModels(ctx).map((item) => item.name)).toEqual(["foo"]);
  });
});
