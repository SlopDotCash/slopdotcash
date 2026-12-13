// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { conditionalGitHub } from "../src/testing/github/conditional.ts";
import { pkcs8FromPem } from "../src/webcrypto.ts";

describe("pkcs8FromPem armor and base64 validation", () => {
  it("decodes valid PKCS#8 and PKCS#1 PEM blocks", () => {
    const pkcs8 = pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n");
    expect(Array.from(pkcs8)).toEqual([0, 0, 0]);

    const pkcs1 = pkcs8FromPem("-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----\n");
    expect(pkcs1[0]).toBe(0x30);
    expect(pkcs1.slice(-3)).toEqual(new Uint8Array([0, 0, 0]));
  });

  it("rejects raw base64 without PEM armor", () => {
    expect(() => pkcs8FromPem("AAAA")).toThrow("The private key is not PEM text");
  });

  it("rejects mismatched BEGIN/END PEM labels and surrounding garbage", () => {
    expect(() => pkcs8FromPem("-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----")).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----")).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem("extra-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----")).toThrow("The private key is not PEM text");
  });

  it("rejects empty or invalid-length base64 bodies with a clean Error", () => {
    expect(() => pkcs8FromPem("-----BEGIN PRIVATE KEY-----\n\n-----END PRIVATE KEY-----")).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----")).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nAAA\n-----END PRIVATE KEY-----")).toThrow("The private key is not PEM text");
  });
});

describe("conditional GitHub fake 304 headers", () => {
  it('keeps the served rate-limit and link headers on a not-modified answer, beside its validators (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const served = async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json", "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1893456000", link: '<https://api.github.com/repos/a/b/pulls?page=2>; rel="next"' },
      });
    const conditional = conditionalGitHub(served as typeof fetch, "Wed, 01 Jan 2030 00:00:00 GMT");
    const first = await conditional.fetch(new Request("https://api.github.com/repos/a/b/pulls"));
    expect(first.status).toBe(200);
    const etag = first.headers.get("etag");
    expect(etag).not.toBeNull();
    const second = await conditional.fetch(new Request("https://api.github.com/repos/a/b/pulls", { headers: { "if-none-match": etag ?? "" } }));
    expect(second.status).toBe(304);
    expect(second.headers.get("etag")).toBe(etag);
    expect(second.headers.get("last-modified")).toBe("Wed, 01 Jan 2030 00:00:00 GMT");
    expect(second.headers.get("x-ratelimit-remaining")).toBe("0");
    expect(second.headers.get("x-ratelimit-reset")).toBe("1893456000");
    expect(second.headers.get("link")).toContain('rel="next"');
  });
});
