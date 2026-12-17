import { describe, expect, it, vi } from "vitest";
import { dispatchPreviewAction } from "../src/page/componentsModel.ts";

describe("dispatchPreviewAction summary", () => {
  it("does not throw on circular or bigint args", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const step = vi.fn(async () => undefined);
    expect(dispatchPreviewAction("onSave", [circular, 1n], undefined, step)).toContain("onSave(");
    expect(step).not.toHaveBeenCalled();
  });
});
