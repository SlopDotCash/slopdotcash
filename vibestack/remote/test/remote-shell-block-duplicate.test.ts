import { describe, expect, it } from "vitest";
import { withShellBlock } from "../cli.ts";

describe("withShellBlock", () => {
  it("drops a second block so it cannot override the refreshed one", () => {
    const once = withShellBlock("# mine\n", "/old/bin");
    const twice = `${once}export EDITOR=vi\n${once}`;
    const out = withShellBlock(twice, "/new/bin");
    expect(out.match(/>>> vibestack remote >>>/g)).toHaveLength(1);
    expect(out).toContain("/new/bin");
    expect(out).not.toContain("/old/bin");
    expect(out).toContain("export EDITOR=vi");
    expect(withShellBlock(out, "/new/bin")).toBe(out);
  });
});
