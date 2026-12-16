import { describe, expect, it } from "vitest";
import { providerFake } from "../src/testing/providers.ts";
describe("provider fake messages", () => {
  it("only text blocks read as provider message text", async () => {
    const fake = providerFake();
    fake.reply(() => true, { text: "ok" });
    const request = new Request("https://api.surplusintelligence.ai/anthropic/v1/messages", { method: "POST", headers: { authorization: "Bearer test", "content-type": "application/json" }, body: JSON.stringify({ model: "m", max_tokens: 10, messages: [{ role: "user", content: [{ type: "image", text: "hidden" }, { type: "text", text: "visible" }] }] }) });
    const response = await fake.handler(request as never);
    expect(response.status).toBe(200);
    expect(fake.calls[0]?.messages).toEqual([{ role: "user", content: "visible" }]);
  });
});
