import { describe, expect, it } from "vitest";
import { fileReceipt, prove } from "../../machine.ts";

describe("prove", () => {
  it("keeps the state's own properties on the copy a second proof makes", () => {
    const state = Object.assign(new Map([["count", 1]]), { label: "door" });
    const first = prove("door", state, { type: "open" });
    const second = prove("door", state, { type: "close" });
    expect(first).toBe(state);
    expect(second).not.toBe(state);
    expect(second.get("count")).toBe(1);
    expect(second.label).toBe("door");
    expect(fileReceipt("door", "creak", first).step).toBe("open");
    expect(fileReceipt("door", "creak", second).step).toBe("close");

    const list = Object.assign([1, 2], { label: "steps" });
    prove("door", list, { type: "open" });
    const copied = prove("door", list, { type: "close" });
    expect([...copied]).toEqual([1, 2]);
    expect(copied.label).toBe("steps");
  });

  it("keeps non-enumerable and __proto__ own properties on the copy", () => {
    const state = new Map([["count", 1]]) as Map<string, number> & { label?: string };
    Object.defineProperty(state, "hidden", { value: "h", enumerable: false });
    Object.defineProperty(state, "__proto__", { value: { tag: 1 }, enumerable: true, writable: true, configurable: true });
    state.label = "door";
    prove("door", state, { type: "open" });
    const second = prove("door", state, { type: "close" }) as typeof state;
    expect(second.get("count")).toBe(1);
    expect(second.label).toBe("door");
    expect(Object.getOwnPropertyDescriptor(second, "hidden")).toMatchObject({ value: "h", enumerable: false });
    expect(Object.hasOwn(second, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(second)).toBe(Map.prototype);
  });
});
