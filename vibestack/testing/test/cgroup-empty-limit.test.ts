import { describe, expect, it } from "vitest";
import { limitOf } from "../../memory.ts";

describe("limitOf", () => {
  it("reads an empty cgroup limit file as no limit, not a limit of zero", () => {
    expect(limitOf("/cg", () => "")).toBeUndefined();
    expect(limitOf("/cg", () => "  \n")).toBeUndefined();
    expect(limitOf("/cg", (file) => (file.endsWith("memory.max") ? "" : "1024\n"))).toBe(1024);
  });

  it("still reads a written limit, zero included, and ignores max", () => {
    expect(limitOf("/cg", (file) => (file.endsWith("memory.max") ? "max\n" : "2048\n"))).toBe(2048);
    expect(limitOf("/cg", () => "0\n")).toBe(0);
    expect(limitOf("/cg", () => undefined)).toBeUndefined();
  });
});
