import { describe, expect, it, vi } from "vitest";
import { writeQuery } from "../src/screens/points/query.ts";
describe("write query without a location", () => {
  it("writing the query where there is no location does nothing", () => {
    vi.stubGlobal("location", undefined);
    vi.stubGlobal("history", undefined);
    expect(() => writeQuery({ page: "2" })).not.toThrow();
    const replaceState = vi.fn();
    vi.stubGlobal("location", { href: "https://example.test/points" });
    vi.stubGlobal("history", { state: null, replaceState });
    writeQuery({ page: "2" }, false);
    expect(replaceState).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
