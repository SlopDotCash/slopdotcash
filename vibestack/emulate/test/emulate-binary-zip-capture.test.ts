import { describe, expect, it } from "vitest";
import { captureExchange } from "../verify.ts";

describe("captureExchange binary bodies", () => {
  it("summarises a zip response as binary instead of decoding it as text", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe, 0x00, 0x01]);
    const exchange = await captureExchange({
      url: "https://example.invalid/archive.zip",
      fetchImpl: async () => new Response(bytes, { headers: { "content-type": "application/zip" } }),
    });
    expect(exchange.response.body).toMatchObject({ kind: "binary", byteLength: bytes.length });
  });
});
