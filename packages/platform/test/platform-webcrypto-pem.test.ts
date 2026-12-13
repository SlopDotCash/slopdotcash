// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { Cause } from "effect";
import { failureLine } from "../src/programExit.ts";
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

describe("failureLine (spec/operations/paymentRun.md, \"Each step of a payments run fails alone and the run reports every failure at its end\")", () => {
  it("keeps the tag and message on one line when the error carries line breaks", () => {
    const error = Object.assign(new Error("first\nsecond"), { _tag: "Boom\r\nForged" });
    expect(failureLine(Cause.fail(error))).toBe("Boom Forged: first second");
    const unicode = Object.assign(new Error("first\u2028second"), { _tag: "Boom\u2029Forged" });
    expect(failureLine(Cause.fail(unicode))).toBe("Boom Forged: first second");
  });
});
