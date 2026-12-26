import { afterEach, describe, expect, it, vi } from "vitest";
import { webStorage, type StorageArea } from "../src/platform/webStorage.ts";

describe("web storage area", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("returns only the named area", () => {
    const local = { name: "local" }; const session = { name: "session" };
    vi.stubGlobal("localStorage", local); vi.stubGlobal("sessionStorage", session);
    expect(webStorage("local")).toBe(local);
    expect(webStorage("session")).toBe(session);
    expect(webStorage("archive" as StorageArea)).toBeUndefined();
  });
});
