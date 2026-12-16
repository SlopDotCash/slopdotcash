import { describe, expect, it } from "vitest";
import { plainText, scanSpec } from "../../scan.ts";

describe("plainText", () => {
  it("a spec saved with a byte order mark still opens with its first heading", () => {
    const lines = scanSpec(plainText("spec.md", "\uFEFF## First story\n\nProse.\n"));
    expect(lines[0]?.kind).toBe("story");
    expect(scanSpec(plainText("spec.md", "## Plain\n"))[0]?.kind).toBe("story");
  });
});
