// spec/frontend/navigation.md, "The browser remembers its requested page independently of authentication"
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeQuery } from "../src/screens/points/query.ts";

describe("writeQuery unchanged value", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("leaves an address that already carries the value untouched, however it is encoded", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("location", { href: "https://slop.cash/points?q=a%20b", search: "?q=a%20b", hash: "" });
    vi.stubGlobal("history", { state: null, replaceState });
    writeQuery({ q: "a b" });
    expect(replaceState).not.toHaveBeenCalled();
  });
  it("still writes a changed value", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("location", { href: "https://slop.cash/points?q=a%20b", search: "?q=a%20b", hash: "" });
    vi.stubGlobal("history", { state: null, replaceState });
    writeQuery({ q: "c d" });
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(String(replaceState.mock.calls[0]?.[2])).toContain("q=c+d");
  });
});
