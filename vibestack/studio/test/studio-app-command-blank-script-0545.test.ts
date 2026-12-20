import { describe, expect, it } from "vitest";
import { formatAppCommand } from "../src/page/projectView.ts";

describe("app command formatting", () => {
  it("names a package script with pnpm and keeps a full command as-is", () => {
    expect(formatAppCommand("dev")).toBe("pnpm dev");
    expect(formatAppCommand("cargo run")).toBe("cargo run");
  });
  it("formats a blank script as no command", () => {
    expect(formatAppCommand("")).toBe("");
    expect(formatAppCommand("   ")).toBe("");
  });
});
