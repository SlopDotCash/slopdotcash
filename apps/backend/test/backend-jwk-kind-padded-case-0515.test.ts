// spec/backend/blueskyReply.md, "A sign-in asks the account's own authorization server for permission to create posts and nothing else"
import { describe, expect, it } from "vitest";
import { privateJwkOf } from "../src/bluesky/es256.ts";

const coordinate = "A".repeat(43);

describe("private JWK kind recording spelling", () => {
  it("reads a padded or differently-cased key type and curve the same as ordinary ones", () => {
    const key = { kty: " ec ", crv: "p-256", x: coordinate, y: coordinate, d: coordinate };
    expect(privateJwkOf(JSON.stringify(key))).toEqual({ kty: "EC", crv: "P-256", x: coordinate, y: coordinate, d: coordinate });
    expect(privateJwkOf(JSON.stringify({ ...key, kty: "EC", crv: "P-256" }))).toEqual({ kty: "EC", crv: "P-256", x: coordinate, y: coordinate, d: coordinate });
  });

  it("still reads another key type or curve as no key", () => {
    const key = { kty: "RSA", crv: "P-256", x: coordinate, y: coordinate, d: coordinate };
    expect(privateJwkOf(JSON.stringify(key))).toBeUndefined();
    expect(privateJwkOf(JSON.stringify({ ...key, kty: "EC", crv: "P-384" }))).toBeUndefined();
  });
});
