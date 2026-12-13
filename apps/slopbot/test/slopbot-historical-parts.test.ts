// spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start"
import { describe, expect, it } from "vitest";
import { historicalParts } from "../src/import/parts.ts";

async function encodeMultipart(envelopeType: string) {
  const form = new FormData();
  form.append("envelope", new File([JSON.stringify({ ok: true })], "envelope.json", { type: envelopeType }));
  form.append("bundle", new File([new Uint8Array([1, 2, 3])], "bundle.bin", { type: "application/octet-stream" }));
  const response = new Response(form);
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "",
  };
}

describe("historicalParts envelope media type handling", () => {
  it("accepts application/json with and without charset=utf-8 parameter", async () => {
    const plain = await encodeMultipart("application/json");
    expect(await historicalParts(plain.bytes, plain.contentType)).toEqual({
      envelope: JSON.stringify({ ok: true }),
      bundle: new Uint8Array([1, 2, 3]),
    });

    const withCharset = await encodeMultipart("application/json; charset=utf-8");
    expect(await historicalParts(withCharset.bytes, withCharset.contentType)).toEqual({
      envelope: JSON.stringify({ ok: true }),
      bundle: new Uint8Array([1, 2, 3]),
    });
  });

  it("rejects non-JSON or non-UTF-8 envelope media types", async () => {
    const textPlain = await encodeMultipart("text/plain");
    expect(await historicalParts(textPlain.bytes, textPlain.contentType)).toBeUndefined();

    const latin1 = await encodeMultipart("application/json; charset=iso-8859-1");
    expect(await historicalParts(latin1.bytes, latin1.contentType)).toBeUndefined();
  });

  it("rejects malformed charset values that merely start with utf-8", async () => {
    for (const envelopeType of [
      "application/json; charset=utf-8=junk",
      "application/json; charset=utf-8=iso-8859-1",
      "application/json; charset=\"utf-8",
      "application/json; charset=utf-8\"",
    ]) {
      const malformed = await encodeMultipart(envelopeType);
      expect(await historicalParts(malformed.bytes, malformed.contentType)).toBeUndefined();
    }

    const quoted = await encodeMultipart("application/json; charset=\"utf-8\"");
    expect(await historicalParts(quoted.bytes, quoted.contentType)).toEqual({
      envelope: JSON.stringify({ ok: true }),
      bundle: new Uint8Array([1, 2, 3]),
    });
  });
});

describe("historicalParts envelope media type parameters", () => {
  it('rejects a malformed media-type parameter instead of reading the envelope as JSON (spec/slopbot/historicalImport.md, "The import needs an administrator, a deployed producer and registered accepted work before the API start")', async () => {
    for (const envelopeType of ["application/json; foo", "application/json;", "application/json; =utf-8", "application/json; charset="]) {
      const malformed = await encodeMultipart(envelopeType);
      expect(await historicalParts(malformed.bytes, malformed.contentType)).toBeUndefined();
    }
    const plain = await encodeMultipart("application/json; charset=utf-8");
    expect(await historicalParts(plain.bytes, plain.contentType)).toEqual({
      envelope: JSON.stringify({ ok: true }),
      bundle: new Uint8Array([1, 2, 3]),
    });
    const quotedSemicolon = await encodeMultipart('application/json; note="a;b"');
    expect(await historicalParts(quotedSemicolon.bytes, quotedSemicolon.contentType)).toEqual({
      envelope: JSON.stringify({ ok: true }),
      bundle: new Uint8Array([1, 2, 3]),
    });
    for (const envelopeType of ['application/json; foo="a"b"', 'application/json; note="unterminated']) {
      const malformed = await encodeMultipart(envelopeType);
      expect(await historicalParts(malformed.bytes, malformed.contentType)).toBeUndefined();
    }
  });
});
