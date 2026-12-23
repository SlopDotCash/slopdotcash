// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { describe, expect, it } from "vitest";
import { announcementOf, shownIcon } from "../src/wallets/core/injected.ts";
const provider = { request: async () => undefined };
const uuid = "123e4567-e89b-42d3-a456-426614174000";
describe("wallet announcement recorded padded", () => {
  it("still offers its name, rdns and icon trimmed", () => {
    const announced = announcementOf({ info: { uuid, name: " MetaMask ", rdns: " io.metamask ", icon: " data:image/png;base64,AAAA " }, provider });
    expect(announced).toEqual({ uuid, name: "MetaMask", rdns: "io.metamask", icon: "data:image/png;base64,AAAA", provider });
    expect(shownIcon(announced?.icon)).toBe("data:image/png;base64,AAAA");
  });
  it("refuses a blank rdns like a blank name", () => {
    expect(announcementOf({ info: { uuid, name: "MetaMask", rdns: "   ", icon: "" }, provider })).toBeUndefined();
    expect(announcementOf({ info: { uuid, name: "   ", rdns: "io.metamask", icon: "" }, provider })).toBeUndefined();
  });
  it("still reads an ordinary announcement exactly as before", () => {
    expect(announcementOf({ info: { uuid: uuid.toUpperCase(), name: "MetaMask", rdns: "io.metamask", icon: "" }, provider })).toEqual({ uuid, name: "MetaMask", rdns: "io.metamask", icon: "", provider });
    expect(announcementOf({ info: { uuid: "not-a-uuid", name: "MetaMask", rdns: "io.metamask", icon: "" }, provider })).toBeUndefined();
    expect(announcementOf(undefined)).toBeUndefined();
  });
});
