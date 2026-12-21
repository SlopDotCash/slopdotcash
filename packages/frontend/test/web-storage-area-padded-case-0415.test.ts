// spec/frontend/projectDrafts.md, "The legacy setup draft is imported once and the store falls back to memory when storage or locks are unavailable"
import { afterEach, describe, expect, it, vi } from "vitest";
import { webStorage } from "../src/platform/webStorage.ts";

describe("storage area recording spelling", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("reads a padded area the same as an ordinary one", () => {
    const session = { name: "session" };
    const local = { name: "local" };
    vi.stubGlobal("sessionStorage", session);
    vi.stubGlobal("localStorage", local);
    expect(webStorage(" Session " as never)).toBe(session);
    expect(webStorage("session")).toBe(session);
    expect(webStorage(" LOCAL " as never)).toBe(local);
    expect(webStorage("local")).toBe(local);
  });
});
