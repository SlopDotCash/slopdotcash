// spec/backend/blueskyReply.md, "A sign-in asks the account's own authorization server for permission to create posts and nothing else"
import { describe, expect, it } from "vitest";
import { privateJwkOf } from "../src/bluesky/es256.ts";

const coordinate = "A".repeat(43);
const other = "E".repeat(43);

describe("privateJwkOf duplicate keys", () => {
  it("refuses a private JWK that names one field twice", () => {
    expect(privateJwkOf(JSON.stringify({ kty: "EC", crv: "P-256", x: coordinate, y: coordinate, d: coordinate }))).toEqual({
      kty: "EC",
      crv: "P-256",
      x: coordinate,
      y: coordinate,
      d: coordinate,
    });
    expect(
      privateJwkOf(`{"kty":"EC","crv":"P-256","x":"${coordinate}","y":"${coordinate}","d":"${other}","d":"${coordinate}"}`),
    ).toBeUndefined();
    expect(
      privateJwkOf(`{"kty":"EC","crv":"P-256","x":"${coordinate}","y":"${coordinate}","d":"${coordinate}","\\u0064":"${other}"}`),
    ).toBeUndefined();
    expect(
      privateJwkOf(`{"kty":"RSA","kty":"EC","crv":"P-256","x":"${coordinate}","y":"${coordinate}","d":"${coordinate}"}`),
    ).toBeUndefined();
  });

  it("does not read a key spelling inside a string or nested value as a duplicate field", () => {
    expect(
      privateJwkOf(
        JSON.stringify({ kty: "EC", crv: "P-256", x: coordinate, y: coordinate, d: coordinate, note: '"d":"not a field"', extra: { d: other } }),
      ),
    ).toEqual({ kty: "EC", crv: "P-256", x: coordinate, y: coordinate, d: coordinate });
  });
});
