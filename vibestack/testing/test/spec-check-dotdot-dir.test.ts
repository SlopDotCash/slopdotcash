import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isUnderSpecCheck } from "../vitest.ts";

describe("isUnderSpecCheck", () => {
  it("counts a child directory literally named ..foo as inside", () => {
    const checked = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-spec-"));
    const child = path.join(checked, "..foo");
    fs.mkdirSync(child);
    expect(isUnderSpecCheck(child, checked)).toBe(true);
    expect(isUnderSpecCheck(checked, checked)).toBe(true);
    expect(isUnderSpecCheck(path.dirname(checked), checked)).toBe(false);
  });
});
