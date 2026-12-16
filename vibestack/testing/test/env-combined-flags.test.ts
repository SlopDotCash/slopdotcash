import { describe, expect, it } from "vitest";
import { scriptOf } from "../../remote/project.ts";

describe("scriptOf through env", () => {
  it("reads combined env flags before the command", () => {
    expect(scriptOf("vsr", ["env", "-iu", "X", "pnpm", "verify"])).toBe("verify");
    expect(scriptOf("vsr", ["env", "-iS", "pnpm verify"])).toBe("verify");
    expect(scriptOf("vsr", ["env", "-u", "X", "pnpm", "verify"])).toBe("verify");
    expect(scriptOf("vsr", ["env", "-uX", "pnpm", "verify"])).toBe("verify");
    expect(scriptOf("vsr", ["env", "--", "pnpm", "verify"])).toBe("verify");
  });
});
