// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { contentsPath, gunzipped } from "../src/value/proofs/encoding.ts";

describe("slopbot proof encoding helpers", () => {
  it("percent-encodes special characters in ref and rejects lone surrogates in contentsPath", () => {
    expect(contentsPath("acme/widget", "src/a b.ts", "abc123")).toBe("/repos/acme/widget/contents/src/a%20b.ts?ref=abc123");
    expect(contentsPath("acme/widget", "README.md", "feat/a#b&c=1")).toBe("/repos/acme/widget/contents/README.md?ref=feat%2Fa%23b%26c%3D1");
    expect(contentsPath("acme/widget", "README.md", "\uD800")).toBeUndefined();
  });

  it("rejects non-integer, negative, and NaN expected sizes in gunzipped", async () => {
    const emptyGz = new Uint8Array(gzipSync(new Uint8Array(0)));
    const payload = new TextEncoder().encode("hello");
    const payloadGz = new Uint8Array(gzipSync(payload));

    expect(await gunzipped(emptyGz, 0)).toEqual(new Uint8Array(0));
    expect(await gunzipped(payloadGz, payload.length)).toEqual(payload);
    expect(await gunzipped(emptyGz, Number.NaN)).toBeUndefined();
    expect(await gunzipped(emptyGz, -1)).toBeUndefined();
    expect(await gunzipped(payloadGz, 5.5)).toBeUndefined();
    expect(await gunzipped(emptyGz, Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});
