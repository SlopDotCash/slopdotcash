import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("generated plain store notify", () => {
  it("isolates a throwing listener so send keeps its Result contract", () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, "../../gen/store-ts.ts"), "utf8");
    expect(source.match(/try \{ listener\(\); \} catch/g)).toHaveLength(2);
    expect(source).not.toContain("for (const listener of [...listeners]) listener();");
  });
});
