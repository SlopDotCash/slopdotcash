import { describe, expect, it } from "vitest";
import { installsPackages } from "../prepare.ts";

describe("installsPackages", () => {
  it("counts bun install steps", () => {
    expect(installsPackages("bun install")).toBe(true);
    expect(installsPackages("bun i --frozen-lockfile")).toBe(true);
  });
  it("keeps the other installers and rejects bun commands that do more", () => {
    expect(installsPackages("pnpm install")).toBe(true);
    expect(installsPackages("npm ci")).toBe(true);
    expect(installsPackages("bun add react")).toBe(false);
    expect(installsPackages("bun run build")).toBe(false);
    expect(installsPackages("bun install && bun run build")).toBe(false);
  });
});
