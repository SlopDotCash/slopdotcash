// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { pkcs8FromPem } from "../src/webcrypto.ts";

describe("pkcs8FromPem canonical base64", () => {
  it("refuses a body whose padding bits are not zero", () => {
    expect(() => pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nAB==\n-----END PRIVATE KEY-----")).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nAAB=\n-----END PRIVATE KEY-----")).toThrow("The private key is not PEM text");
    expect(Array.from(pkcs8FromPem("-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----"))).toEqual([0, 0, 0]);
  });
});
