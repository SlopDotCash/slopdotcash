import { describe, expect, it } from "vitest";
import { resolveDriverCwd } from "../../conform.ts";

describe("resolveDriverCwd", () => {
  it("a driver cwd under the filesystem root is inside the project", () => {
    expect(resolveDriverCwd("/", { cwd: "tmp" } as never)).toBe("/tmp");
    expect(resolveDriverCwd("/proj", { cwd: "sub" } as never)).toBe("/proj/sub");
    expect(() => resolveDriverCwd("/proj", { cwd: "../etc" } as never)).toThrow("escapes project root");
  });
});
