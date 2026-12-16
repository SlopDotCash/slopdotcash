import { describe, expect, it } from "vitest";
import { openingOf } from "../src/address.ts";

describe("security settings hash case", () => {
  it("opens security settings from a capitalised hash", () => {
    expect(openingOf("/account", "", "#Security-Settings")).toMatchObject({ type: "open", securitySettings: true });
    expect(openingOf("/account", "", "#security-settings")).toMatchObject({ type: "open", securitySettings: true });
    expect(openingOf("/account", "", "#wallets")).toMatchObject({ type: "open", securitySettings: false });
  });
});
