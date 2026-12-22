// spec/frontend/walletConsent.md, "Discovery offers announced and legacy providers and refuses conflicting ones"
import { describe, expect, it } from "vitest";
import { shownIcon } from "../src/wallets/core/injected.ts";

describe("wallet icon recording spelling", () => {
  it("shows a padded or capitalised icon the same as an ordinary one", () => {
    expect(shownIcon(" data:image/png;base64,AA== ")).toBe("data:image/png;base64,AA==");
    expect(shownIcon("DATA:IMAGE/PNG;base64,AA==")).toBe("DATA:IMAGE/PNG;base64,AA==");
    expect(shownIcon(undefined, " data:image/svg+xml,<svg/> ")).toBe("data:image/svg+xml,<svg/>");
    expect(shownIcon("data:image/png;base64,AA==")).toBe("data:image/png;base64,AA==");
  });

  it("still reads a non-image or blank candidate as no icon", () => {
    expect(shownIcon(" https://example.com/icon.png ")).toBeUndefined();
    expect(shownIcon("data:text/html;base64,AA==")).toBeUndefined();
    expect(shownIcon("   ", undefined)).toBeUndefined();
  });
});
