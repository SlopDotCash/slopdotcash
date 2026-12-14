import { describe, expect, it } from "vitest";
import { registeredVaults } from "../src/watch/registry.vibe";

const registry = (project: unknown) => ({ schemaVersion: "1", projects: [project] });
const vault = { kind: "monthly", network: "base-mainnet", vault: "0xabc" };

describe("registeredVaults", () => {
  it("reads vaults, skips prize deployments, and tolerates absent escrow", () => {
    expect(registeredVaults(registry({ id: "p", escrow: { deployments: [vault, { kind: "prize" }] } })))
      .toEqual({ vaults: [{ projectId: "p", network: "base-mainnet", vault: "0xabc" }] });
    expect(registeredVaults(registry({ id: "p", escrow: { deployments: [] } }))).toEqual({ vaults: [] });
    expect(registeredVaults(registry({ id: "p" }))).toEqual({ vaults: [] });
    expect(registeredVaults(registry({ id: "p", escrow: {} }))).toEqual({ vaults: [] });
  });

  it("refuses null or malformed escrow/deployments instead of shrinking the watch", () => {
    for (const project of [
      { id: "p", escrow: null },
      { id: "p", escrow: { deployments: null } },
      { id: "p", escrow: { deployments: "x" } },
      { id: "p", escrow: "x" },
    ]) {
      expect(registeredVaults(registry(project))).toEqual({ error: "Registry project p has invalid deployments" });
    }
  });
});
