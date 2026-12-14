import { describe, expect, it } from "vitest";
import { pkcs8FromPem } from "../src/webcrypto.ts";

const pem = (body: string) => `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`;

describe("pkcs8FromPem canonical base64", () => {
  it('refuses a private-key body whose pad bits are not zero (spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub")', () => {
    expect([...pkcs8FromPem(pem("QQ=="))]).toEqual([65]);
    expect([...pkcs8FromPem(pem("QUI="))]).toEqual([65, 66]);
    expect(() => pkcs8FromPem(pem("QR=="))).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem(pem("QS=="))).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem(pem("QUJ="))).toThrow("The private key is not PEM text");
    expect(() => pkcs8FromPem(pem("QQ"))).toThrow("The private key is not PEM text");
  });
});
