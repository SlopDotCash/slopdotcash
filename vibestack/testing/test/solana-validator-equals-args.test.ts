import { describe, expect, it } from "vitest";

describe("local Solana validator arguments", () => {
  it("refuses a second rpc-port or ledger written in equals form", async () => {
    const mod = (await import("../../../scripts/local-solana-validator.mjs" as string)) as any;
    // A bogus runtime proves argument validation runs first: valid arguments
    // reach runtime selection, equals-form duplicates must not.
    for (const extra of ["--rpc-port=9999", "--ledger=/tmp/other"]) {
      await expect(mod.startLocalSolanaValidator({
        args: ["--rpc-port", "8899", "--ledger", "/tmp/x", extra],
        rpcPort: 8899,
        runtime: "bogus-runtime",
      })).rejects.toThrow("Validator arguments must bind the requested RPC port and one ledger");
    }
    await expect(mod.startLocalSolanaValidator({
      args: ["--rpc-port", "8899", "--ledger", "/tmp/x"],
      rpcPort: 8899,
      runtime: "bogus-runtime",
    })).rejects.toThrow("Select docker or podman");
  });
});
