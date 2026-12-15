// spec/settlement/vaultSnapshots.md, "Retry recognizes the exact creation transaction before checking a revision"; spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config's identity authority and fee recipient"
import { describe, expect, it } from "vitest";
import { initializeVault } from "../src/chain/solana/creation.ts";
describe("creation delay negative", () => {
  it("a negative delay is outside the program range", () => {
    expect(initializeVault({ bindingDelay: -1n, rotationDelay: 0n } as never)).toEqual({ kind: "refused", issue: "delayOutOfRange" });
    expect(initializeVault({ bindingDelay: 0n, rotationDelay: -1n } as never)).toEqual({ kind: "refused", issue: "delayOutOfRange" });
  });
  it("a delay past the maximum still refuses the same way", () => {
    expect(initializeVault({ bindingDelay: 31n * 86_400n, rotationDelay: 0n } as never)).toEqual({ kind: "refused", issue: "delayOutOfRange" });
  });
});
