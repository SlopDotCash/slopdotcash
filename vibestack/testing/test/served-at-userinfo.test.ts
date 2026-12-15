import { describe, expect, it } from "vitest";
import { servedAt } from "../../util.ts";

describe("servedAt", () => {
  it("does not read a host that is only userinfo as the served address", () => {
    expect(servedAt("Local: http://localhost:3000@evil.example/")).toBeUndefined();
    expect(servedAt("Local: http://127.0.0.1:3000@evil.example/")).toBeUndefined();
    expect(servedAt("Local: http://localhost:3000.evil.example/")).toBeUndefined();
  });

  it("still reads the address a dev server prints", () => {
    expect(servedAt("Local: http://localhost:3000/")).toBe("http://localhost:3000/");
    expect(servedAt("Local: http://localhost:3000/@user")).toBe("http://localhost:3000/@user");
    expect(servedAt("ready at http://[::1]:5173.")).toBe("http://[::1]:5173");
  });
});
