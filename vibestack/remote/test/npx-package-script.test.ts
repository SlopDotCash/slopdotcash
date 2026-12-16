import { describe, expect, it } from "vitest";
import { scriptOf } from "../project.ts";

describe("scriptOf", () => {
  it("npx -p names a package, not the script that runs", () => {
    expect(scriptOf("npx", ["-p", "typescript", "tsc"])).toBe("tsc");
    expect(scriptOf("npx", ["--package=typescript", "tsc"])).toBe("tsc");
    expect(scriptOf("npx", ["-y", "tsc"])).toBe("tsc");
    expect(scriptOf("npx", ["tsc"])).toBe("tsc");
  });
});
