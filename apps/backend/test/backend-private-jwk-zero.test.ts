// spec/backend/blueskyReply.md, "A sign-in asks the account's own authorization server for permission to create posts and nothing else"
import { describe, expect, it } from "vitest";
import { privateJwkOf } from "../src/bluesky/es256.ts";

const zero = "A".repeat(43);
const one = `${"A".repeat(42)}E`;

describe("private JWK", () => {
  it("refuses a zero coordinate or private scalar", () => {
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: one, y: one, d: one }))).toBeDefined();
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: zero, y: one, d: one }))).toBeUndefined();
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: one, y: zero, d: one }))).toBeUndefined();
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: one, y: one, d: zero }))).toBeUndefined();
  });
});
