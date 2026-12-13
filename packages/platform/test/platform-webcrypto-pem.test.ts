// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { createTangledEmulator } from "../src/testing/emulate/tangled.ts";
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

describe("Tangled emulator ticket page", () => {
  it('shows a seeded title containing markup as text (spec/points/tangledAwards.md, "Story: Credit a merge on Charter\'s Tangled copy through a reviewed award")', async () => {
    const emulator = await createTangledEmulator();
    try {
      emulator.seedTicket({ ticket: 7, author: "did:plc:author", title: "</title><script>alert(1)</script>", targetBranch: "main", state: "completed", createdAt: "2026-12-04T00:00:00Z", heads: [] });
      const page = await fetch(`${emulator.origin}/owner/repo/pulls/7`);
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
      expect(html).not.toContain("<script>alert(1)</script>");
    } finally {
      await emulator.stop();
    }
  });
});
