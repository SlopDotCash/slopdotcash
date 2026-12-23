// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { describe, expect, it } from "vitest";
import { shownIcon } from "../src/wallets/core/injected.ts";
describe("wallet icon recorded padded", () => {
  it("still shows instead of falling back", () => {
    expect(shownIcon(" data:image/png;base64,AAAA ")).toBe("data:image/png;base64,AAAA");
    expect(shownIcon(undefined, "   ", "\tdata:image/svg+xml,<svg/>\n")).toBe("data:image/svg+xml,<svg/>");
  });
  it("still shows an ordinary icon and refuses a remote or non-image one", () => {
    expect(shownIcon("data:image/webp;base64,AAAA")).toBe("data:image/webp;base64,AAAA");
    expect(shownIcon(" https://example.com/icon.png ")).toBeUndefined();
    expect(shownIcon("data:text/html;base64,AAAA")).toBeUndefined();
    expect(shownIcon()).toBeUndefined();
    expect(shownIcon(undefined, "")).toBeUndefined();
  });
});
