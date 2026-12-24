import { afterEach, describe, expect, it, vi } from "vitest";
import { webStorage } from "../src/platform/webStorage.ts";

describe("a storage area recorded in another spelling", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("still returns the area that was asked for", () => {
    const session = { name: "session" };
    const local = { name: "local" };
    vi.stubGlobal("sessionStorage", session);
    vi.stubGlobal("localStorage", local);
    expect(webStorage(" Session " as never)).toBe(session);
    expect(webStorage("LOCAL" as never)).toBe(local);
    expect(webStorage("session")).toBe(session);
    expect(webStorage("local")).toBe(local);
  });
  it("returns no storage for an unknown area instead of local storage", () => {
    vi.stubGlobal("localStorage", { name: "local" });
    expect(webStorage("memory" as never)).toBeUndefined();
    expect(webStorage("" as never)).toBeUndefined();
  });
});
