import { describe, expect, it } from "vitest";
import { initializeVault } from "../src/chain/solana/creation.ts";

const system = "11111111111111111111111111111111";
const creation = (purpose: string, kind: string) => ({
  program: system,
  owner: system,
  asset: { kind },
  projectDigest: "11".repeat(32),
  networkDomain: "22".repeat(32),
  identityAuthority: system,
  feeRecipient: system,
  bindingDelay: 0n,
  rotationDelay: 0n,
  purpose,
  monthly: { cap: 100n, enabled: true },
}) as never;

describe("a Solana creation purpose or asset kind recorded in lower case", () => {
  it("still plans as itself", () => {
    const variant = initializeVault(creation(" ordinary ", "native"));
    expect(variant.kind).toBe("planned");
    expect(variant).toEqual(initializeVault(creation("Ordinary", "Native")));
  });
});
