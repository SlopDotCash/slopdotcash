// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"

/** @throws {never} */
export function processVariable(name: "KEEPER_EVM_PRIVATE_KEY" | "KEEPER_SOLANA_SIGNER_SEED"): string | undefined {
  const value = process.env[name];
  return value === undefined || value.trim() === "" ? undefined : value;
}
