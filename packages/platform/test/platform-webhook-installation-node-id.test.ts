import { describe, expect, it } from "vitest";
import { signedDelivery } from "../src/testing/github/webhooks.ts";
describe("webhook installation node id", () => {
  it("is the encoded id GitHub sends", async () => {
    const request = signedDelivery({ id: "1", webhookSecret: "secret" } as never, "ping", {}, { installationId: 123 });
    const body = await request.json() as { installation: { node_id: string } };
    expect(body.installation.node_id).toBe(Buffer.from("012:IntegrationInstallation123").toString("base64"));
  });
});
