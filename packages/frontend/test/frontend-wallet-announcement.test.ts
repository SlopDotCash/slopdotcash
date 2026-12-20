// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { describe, expect, it } from "vitest";
import { announcementOf } from "../src/wallets/core/injected.ts";

const provider = { request: async () => null };
const uuid = "123e4567-e89b-42d3-a456-426614174000";

function announcement(info: Record<string, unknown>) {
  return announcementOf({ info: { uuid, name: "Example Wallet", rdns: "com.example.wallet", icon: "", ...info }, provider });
}

describe("EIP-6963 announcement metadata", () => {
  it("normalizes the displayed name and reverse-DNS identifier", () => {
    expect(announcement({ name: "  Example Wallet  ", rdns: "COM.Example.Wallet" })).toMatchObject({
      name: "Example Wallet",
      rdns: "com.example.wallet",
    });
  });

  it("refuses an announcement without a usable reverse-DNS identifier", () => {
    for (const rdns of ["", "   ", "wallet", "com example wallet", "-com.example", "com..example"]) {
      expect(announcement({ rdns })).toBeUndefined();
    }
  });

  it("refuses a wallet name carrying control characters", () => {
    expect(announcement({ name: "Example\nWallet" })).toBeUndefined();
    expect(announcement({ name: "Example\u0000Wallet" })).toBeUndefined();
  });
});
