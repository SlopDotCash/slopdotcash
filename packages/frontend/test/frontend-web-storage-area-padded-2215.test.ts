// spec/frontend/projectDrafts.md, "The legacy setup draft is imported once and the store falls back to memory when storage or locks are unavailable"
import { describe, expect, it, vi } from "vitest";
import { webStorage } from "../src/platform/webStorage.ts";

describe("storage area recording spelling", () => {
  it("opens a padded area the same as an ordinary one", () => {
    const session = { kind: "session" };
    const local = { kind: "local" };
    vi.stubGlobal("sessionStorage", session);
    vi.stubGlobal("localStorage", local);
    try {
      expect(webStorage(" Session " as never)).toBe(session);
      expect(webStorage("session")).toBe(session);
      expect(webStorage(" Local " as never)).toBe(local);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still opens the local store for any other area", () => {
    const local = { kind: "local" };
    vi.stubGlobal("sessionStorage", { kind: "session" });
    vi.stubGlobal("localStorage", local);
    try {
      expect(webStorage("bogus" as never)).toBe(local);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
