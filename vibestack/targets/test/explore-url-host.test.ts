import { describe, expect, it } from "vitest";
import { parseExplore } from "../../config.ts";

describe("parseExplore url", () => {
  it("refuses an http url with no host", () => {
    expect(() => parseExplore({ url: "http://:99999" }, "explore", "vibestack.json")).toThrow(/must be an http/);
    expect(() => parseExplore({ url: "http://[bad" }, "explore", "vibestack.json")).toThrow(/must be an http/);
  });

  it("still accepts a hosted url", () => {
    expect(parseExplore({ url: "http://127.0.0.1:5173/app" }, "explore", "vibestack.json").url).toBe("http://127.0.0.1:5173/app");
  });
});
