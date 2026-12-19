// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"
import { describe, expect, it } from "vitest";
import { historicalParts } from "../src/import/parts.ts";

async function encodeMultipart(envelopeText: string) {
  const form = new FormData();
  form.append("envelope", new File([envelopeText], "envelope.json", { type: "application/json" }));
  form.append("bundle", new File([new Uint8Array([1, 2, 3])], "bundle.bin", { type: "application/octet-stream" }));
  const response = new Response(form);
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "",
  };
}

describe("historicalParts empty envelope", () => {
  it("refuses a zero-byte envelope part", async () => {
    const empty = await encodeMultipart("");
    expect(await historicalParts(empty.bytes, empty.contentType)).toBeUndefined();
  });

  it("still returns an ordinary envelope and bundle", async () => {
    const ordinary = await encodeMultipart(JSON.stringify({ ok: true }));
    expect(await historicalParts(ordinary.bytes, ordinary.contentType)).toEqual({
      envelope: JSON.stringify({ ok: true }),
      bundle: new Uint8Array([1, 2, 3]),
    });
  });
});
