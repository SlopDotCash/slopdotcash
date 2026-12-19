// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { deploymentOf } from "../src/wallets/owner/commitmentCalls.ts";

const base = { network: "base-mainnet", vault: "0x01", owner: "0x02", asset: "0x03" };

describe("deploymentOf optional fields", () => {
  it("refuses a deployment whose optional field is present but not a string", () => {
    expect(deploymentOf({ ...base, codeSha256: 123 })).toBeUndefined();
    expect(deploymentOf({ ...base, registrar: { address: "0x04" } })).toBeUndefined();
    expect(deploymentOf({ ...base, bindingDelaySeconds: 60 })).toBeUndefined();
    expect(deploymentOf({ ...base, evmUpgrade: { vaultImplementation: "0x04" } })).toBeUndefined();
  });

  it("keeps absent, null and string optional fields", () => {
    expect(deploymentOf(base)).toEqual(base);
    expect(deploymentOf({ ...base, codeSha256: null, factory: null, evmUpgrade: null })).toEqual(base);
    expect(deploymentOf({ ...base, codeSha256: "abc", registrar: "0x04" })).toEqual({ ...base, codeSha256: "abc", registrar: "0x04" });
  });
});
