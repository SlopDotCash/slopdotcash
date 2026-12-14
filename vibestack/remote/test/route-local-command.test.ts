import { describe, expect, it } from "vitest";
import { requirementsFor, route, type Requirements } from "../project.ts";

describe("route local commands", () => {
  it("keeps a vibestack local command local only where it is the program run", () => {
    const needs = (script: string | null): Requirements => requirementsFor([], script);
    expect(route("pnpm", ["run", "verify", "--", "vibestack", "remote"], needs))
      .toEqual({ where: "remote", argv: ["pnpm", "run", "verify", "--", "vibestack", "remote"], script: "verify" });
    expect(route("pnpm", ["exec", "echo", "vibestack", "remote"], needs)).toMatchObject({ where: "remote", script: "echo" });
    expect(route("pnpm", ["exec", "vibestack", "remote", "enable"], needs)).toEqual({ where: "local" });
    expect(route("vsr", ["node", "vibestack/spec.ts", "remote", "status"], needs)).toEqual({ where: "local" });
    expect(route("vsr", ["node", "--max-old-space-size=4096", "vibestack/spec.ts", "remote", "enable"], needs)).toEqual({ where: "local" });
    expect(route("vsr", ["node", "--require", "./setup.js", "vibestack/spec.ts", "remote", "enable"], needs)).toEqual({ where: "local" });
    expect(route("vsr", ["node", "--eval", "1", "vibestack", "remote"], needs)).toMatchObject({ where: "remote", script: "node" });
    expect(route("vsr", ["echo", "vibestack", "remote"], needs)).toMatchObject({ where: "remote", script: "echo" });
  });
});
