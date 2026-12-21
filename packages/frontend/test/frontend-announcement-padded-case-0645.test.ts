// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { describe, expect, it } from "vitest";
import { announcementOf } from "../src/wallets/core/injected.ts";

const provider = { request: async () => undefined };
const uuid = "550e8400-e29b-41d4-a716-446655440000";

describe("wallet announcement recording spelling", () => {
  it("reads a padded announcement the same as an ordinary one", () => {
    const padded = { info: { uuid: ` ${uuid.toUpperCase()} `, name: " Example Wallet ", rdns: " com.example.wallet ", icon: " data:image/png;base64,AA== " }, provider };
    expect(announcementOf(padded)).toEqual({ uuid, name: "Example Wallet", rdns: "com.example.wallet", icon: "data:image/png;base64,AA==", provider });
    const ordinary = { info: { uuid, name: "Example Wallet", rdns: "com.example.wallet", icon: "data:image/png;base64,AA==" }, provider };
    expect(announcementOf(ordinary)).toEqual({ uuid, name: "Example Wallet", rdns: "com.example.wallet", icon: "data:image/png;base64,AA==", provider });
  });

  it("still reads a malformed uuid or a blank name as no announcement", () => {
    expect(announcementOf({ info: { uuid: " not-a-uuid ", name: "Example Wallet", rdns: "com.example.wallet", icon: "" }, provider })).toBeUndefined();
    expect(announcementOf({ info: { uuid, name: "   ", rdns: "com.example.wallet", icon: "" }, provider })).toBeUndefined();
  });
});
