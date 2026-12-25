import { describe, expect, it } from "vitest";
import { openingOf } from "../src/address.ts";

describe("address hash spelling reading", () => {
  it("reads a padded or capitalised security-settings hash as that section", () => {
    expect(openingOf("/wallet", "", "#security-settings")).toMatchObject({ securitySettings: true });
    expect(openingOf("/wallet", "", "#Security-Settings")).toMatchObject({ securitySettings: true });
    expect(openingOf("/wallet", "", " #SECURITY-SETTINGS ")).toMatchObject({ securitySettings: true });
    expect(openingOf("/wallet", "", "#funding")).toMatchObject({ securitySettings: false });
    expect(openingOf("/wallet", "", "")).toMatchObject({ securitySettings: false });
  });
});
