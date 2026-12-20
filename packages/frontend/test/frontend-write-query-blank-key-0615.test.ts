// spec/frontend/navigation.md, "The browser remembers its requested page independently of authentication"
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeQuery } from "../src/screens/points/query.ts";

describe("writing the points query", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("writes named keys and no nameless parameter for a blank key", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("location", { href: "https://slop.cash/points", search: "", hash: "" });
    vi.stubGlobal("history", { state: null, replaceState });
    writeQuery({ "": "x", "  ": "y", " page ": "2" }, false);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(String(replaceState.mock.calls[0]?.[2])).toBe("https://slop.cash/points?page=2");
  });
});
