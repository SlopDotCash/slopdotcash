import { describe, expect, it, vi } from "vitest";
import { leaveFor } from "../src/session/address.ts";
describe("leave for an invalid path", () => {
  it("a path the browser refuses does not throw", () => {
    const assign = vi.fn(() => { throw new TypeError("invalid"); });
    vi.stubGlobal("location", { assign });
    expect(() => leaveFor("http://[bad")).not.toThrow();
    expect(assign).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
