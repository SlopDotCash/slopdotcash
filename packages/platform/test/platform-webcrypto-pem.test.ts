// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";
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

describe("GitHub fake OAuth authorize state", () => {
  it('echoes the state only when the authorize request carried one (spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900024, login: "maintainer" });
    const authorize = (extra: string) =>
      fake.fetch(`https://github.com/login/oauth/authorize?client_id=${fake.app.clientId}&login=maintainer&redirect_uri=${encodeURIComponent("https://example.com/callback?next=/home")}&code_challenge=challenge&code_challenge_method=S256${extra}`);
    const without = await authorize("");
    expect(without.status).toBe(302);
    const withoutTarget = new URL(without.headers.get("location") ?? "");
    expect(withoutTarget.searchParams.get("code")).not.toBeNull();
    expect(withoutTarget.searchParams.get("next")).toBe("/home");
    expect(withoutTarget.searchParams.has("state")).toBe(false);
    const withState = await authorize("&state=xyz");
    expect(new URL(withState.headers.get("location") ?? "").searchParams.get("state")).toBe("xyz");
  });
});
