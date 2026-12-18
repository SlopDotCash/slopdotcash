import { describe, expect, it } from "vitest";
import { historicalParts } from "../src/import/parts.ts";

async function encodeMultipart(envelope: string) {
  const form = new FormData();
  form.append("envelope", new File([envelope], "envelope.json", { type: "application/json" }));
  form.append("bundle", new File([new Uint8Array([1, 2, 3])], "bundle.bin", { type: "application/octet-stream" }));
  const response = new Response(form);
  return { bytes: new Uint8Array(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "" };
}

describe("historicalParts empty envelope", () => {
  it("refuses an empty envelope and still accepts a written one", async () => {
    const empty = await encodeMultipart("");
    expect(await historicalParts(empty.bytes, empty.contentType)).toBeUndefined();
    const written = await encodeMultipart(JSON.stringify({ ok: true }));
    expect(await historicalParts(written.bytes, written.contentType)).toEqual({
      envelope: JSON.stringify({ ok: true }),
      bundle: new Uint8Array([1, 2, 3]),
    });
  });
});
