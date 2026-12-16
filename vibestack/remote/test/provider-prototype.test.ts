import { describe, expect, it } from "vitest";
import type { MachineConfig } from "../machine.ts";
import { providerFor } from "../provider.ts";

const machine = (defaultProvider: string, providers: MachineConfig["providers"] = {}): MachineConfig => ({
  defaultProvider,
  providers,
  homeFiles: [],
  onUnavailable: "fail",
});

describe("remote provider selection", () => {
  it("does not treat an inherited Object member as a configured provider", () => {
    for (const name of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(() => providerFor(machine(name), null)).toThrow("no remote provider is configured");
    }
    expect(() => providerFor(machine("pool", { pool: { kind: "ssh", boxes: [] } }), { provider: "toString" })).toThrow(
      "no remote provider is configured",
    );
  });

  it("still selects a provider that is actually configured under such a name", () => {
    expect(providerFor(machine("toString", { toString: { kind: "ssh", boxes: [] } }), null).name).toBe("toString");
  });
});
