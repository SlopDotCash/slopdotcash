import { describe, expect, it } from "vitest";
import { modelPropName } from "../src/page/componentsModel.ts";

const component = (props: unknown[]) => ({ model: { module: "order", state: "Order" }, props, stories: [] }) as never;

describe("modelPropName", () => {
  it("does not hand the model state to a same-named string prop", () => {
    expect(modelPropName(component([{ name: "order", kind: "string" }, { name: "state", kind: "object" }]))).toBe("state");
  });
  it("still takes a same-named object prop", () => {
    expect(modelPropName(component([{ name: "Order", kind: "object" }]))).toBe("Order");
  });
});
