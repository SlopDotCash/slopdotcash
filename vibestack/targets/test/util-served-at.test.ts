import { describe, expect, it } from "vitest";
import { servedAt } from "../../util.ts";

describe("servedAt", () => {
  it("reads the local address a development server prints", () => {
    expect(servedAt("Local: http://localhost:5173/")).toBe("http://localhost:5173/");
    expect(servedAt("(http://[::1]:8080/app).")).toBe("http://[::1]:8080/app");
    expect(servedAt("http://localhost:5173?x=1")).toBe("http://localhost:5173?x=1");
  });

  it("does not read another host named after userinfo as the local address", () => {
    expect(servedAt("http://localhost:5173@evil.example/")).toBeUndefined();
    expect(servedAt("https://example.com:5173/")).toBeUndefined();
  });

  it("does not read a port no server can serve on", () => {
    expect(servedAt("http://127.0.0.1:99999/")).toBeUndefined();
    expect(servedAt("http://localhost:0/")).toBeUndefined();
  });
});
