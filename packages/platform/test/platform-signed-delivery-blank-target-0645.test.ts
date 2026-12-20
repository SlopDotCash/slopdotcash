// spec/slopbot/webhookDelivery.md, "Bounded bytes and strict object decoding are required"
import { describe, expect, it } from "vitest";
import { signedDelivery } from "../src/testing/github/webhooks.ts";

const app = { id: "1", webhookSecret: "secret" } as Parameters<typeof signedDelivery>[0];

describe("signed delivery", () => {
  it("falls back for a blank target and reads a padded one trimmed", () => {
    const blank = signedDelivery(app, "push", {}, { url: "  ", deliveryId: "" });
    expect(blank.url).toBe("https://slopbot.test/github/webhook");
    expect(blank.headers.get("x-github-delivery")).toBeTruthy();
    const padded = signedDelivery(app, "push", {}, { url: " https://example.test/hook ", deliveryId: " d-1 " });
    expect(padded.url).toBe("https://example.test/hook");
    expect(padded.headers.get("x-github-delivery")).toBe("d-1");
  });
});
