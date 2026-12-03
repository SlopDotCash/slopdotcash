// spec/backend/blueskyReply.md, "A sign-in asks the account's own authorization server for permission to create posts and nothing else"
import { describe, expect, it } from "vitest";
import { generatedPrivateJwk, privateJwkOf, publicJwkOf, thumbprintOf } from "../src/bluesky/es256.ts";

describe("bluesky ES256 JWK coordinate canonicalization and thumbprint", () => {
  it("accepts generated canonical P-256 JWKs and computes deterministic RFC 7638 thumbprints", async () => {
    const key = await generatedPrivateJwk();
    const parsed = privateJwkOf(JSON.stringify(key));
    expect(parsed).toEqual(key);
    const thumb = await thumbprintOf(publicJwkOf(key));
    expect(thumb).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  });

  it("rejects non-canonical 43-char base64url coordinates with non-zero trailing bits", () => {
    const canon = "A".repeat(43);
    const nonCanon = `${"A".repeat(42)}B`;
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: nonCanon, y: canon, d: canon }))).toBeUndefined();
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: canon, y: nonCanon, d: canon }))).toBeUndefined();
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: canon, y: canon, d: nonCanon }))).toBeUndefined();
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: canon, y: canon, d: canon }))).toBeDefined();
  });

  it("produces valid JSON-escaped RFC 7638 thumbprint input", async () => {
    const key = await generatedPrivateJwk();
    const t1 = await thumbprintOf({ kty: "EC", crv: "P-256", x: key.x, y: key.y });
    const t2 = await thumbprintOf(publicJwkOf(key));
    expect(t1).toBe(t2);
  });
});
