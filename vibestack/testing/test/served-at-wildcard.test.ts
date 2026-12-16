import { describe, expect, it } from "vitest";
import { servedAt } from "../../util.ts";

describe("servedAt", () => {
  it("reads a wildcard bind address as localhost", () => {
    expect(servedAt("Local: http://0.0.0.0:5173/")).toBe("http://localhost:5173/");
    expect(servedAt("Local: http://[::]:5173/app.")).toBe("http://localhost:5173/app");
    expect(servedAt("Local: http://localhost:5173/")).toBe("http://localhost:5173/");
    expect(servedAt("Local: http://[::1]:5173/")).toBe("http://[::1]:5173/");
    expect(servedAt("Local: http://0.0.0.0.example:5173/")).toBeUndefined();
  });
});
