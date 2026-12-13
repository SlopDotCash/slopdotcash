import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

type KnipConfig = { compilers: { vibe: (text: string, filePath: string) => string } };

describe("knip compileVibe", () => {
  it("marks an export spread in its own file as used in-file, but not a member of the same name", async () => {
    const specifier = pathToFileURL(path.join(import.meta.dirname, "..", "..", "..", "knip.config.js")).href;
    const config = (await import(specifier) as { default: KnipConfig }).default;
    const spread = "export const base = { a: 1 }\nexport const merged = { ...base, b: 2 }\n";
    expect(config.compilers.vibe(spread, "spread.vibe")).toContain("void base");
    const member = "export const base = { a: 1 }\nexport const merged = { value: other.base }\n";
    expect(config.compilers.vibe(member, "member.vibe")).not.toContain("void base");
  });
});
