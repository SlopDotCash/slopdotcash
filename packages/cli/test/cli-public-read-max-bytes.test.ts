import { describe, expect, it, vi } from "vitest";
import { readText } from "../src/commands/publicRead.ts";
describe("public read byte limit", () => {
  it("an impossible byte limit refuses before fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(readText("https://example.com", "/data.json", Number.NaN)).rejects.toThrow("impossible byte limit");
    await expect(readText("https://example.com", "/data.json", -1)).rejects.toThrow("impossible byte limit");
    await expect(readText("https://example.com", "/data.json", 1.5)).rejects.toThrow("impossible byte limit");
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
