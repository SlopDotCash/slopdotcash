import { describe, expect, it } from "vitest";
import { servedAt } from "../../util.ts";

describe("servedAt", () => {
  it("reads the loopback address a development server printed", () => {
    expect(servedAt("ready at http://localhost:5173/console")).toBe("http://localhost:5173/console");
    expect(servedAt("(http://[::1]:4000/)")).toBe("http://[::1]:4000/");
  });

  it("does not read an address whose real host is not loopback, or whose port cannot be served", () => {
    expect(servedAt("ready at http://localhost:5173@evil.example/")).toBeUndefined();
    expect(servedAt("ready at http://localhost:99999/")).toBeUndefined();
    expect(servedAt("ready at http://localhost:0/")).toBeUndefined();
  });
});
