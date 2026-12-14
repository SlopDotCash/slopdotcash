import { describe, expect, it } from "vitest";
import { readText } from "../src/commands/publicRead.ts";

describe("readText maxBytes", () => {
  it("refuses a non-finite, negative or fractional byte limit before fetching", async () => {
    await expect(readText("https://example.com", "/data.json", Number.NaN)).rejects.toThrow("byte limit");
    await expect(readText("https://example.com", "/data.json", Number.POSITIVE_INFINITY)).rejects.toThrow("byte limit");
    await expect(readText("https://example.com", "/data.json", -1)).rejects.toThrow("byte limit");
    await expect(readText("https://example.com", "/data.json", 4.5)).rejects.toThrow("byte limit");
  });
});
