import { describe, expect, it, vi } from "vitest";
import { dispatchPreviewAction } from "../src/page/componentsModel.ts";

describe("dispatchPreviewAction summary", () => {
  it("formats BigInt, cyclic, undefined and function arguments instead of throwing", () => {
    const step = vi.fn(async () => {});
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(dispatchPreviewAction("onAmount", [1n], undefined, step, true)).toBe("onAmount(1n)");
    expect(dispatchPreviewAction("onAmount", [{ amount: 2n }], undefined, step)).toContain("2n");
    expect(dispatchPreviewAction("onPick", [cyclic], undefined, step)).toContain("[Circular]");
    const shared = { x: 1 };
    expect(dispatchPreviewAction("onPick", [{ p: shared, q: shared }], undefined, step))
      .toBe('onPick({"p":{"x":1},"q":{"x":1}})');
    expect(dispatchPreviewAction("onPick", [undefined], undefined, step)).toBe("onPick(undefined)");
    expect(dispatchPreviewAction("onPick", [() => 1], undefined, step)).toContain("=>");
    expect(step).not.toHaveBeenCalled();
  });
});
