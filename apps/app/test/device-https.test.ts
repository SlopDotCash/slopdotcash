// spec/app/index.md, "Story: Open a page by its address"
import { createPrivateKey, X509Certificate } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { deviceHttpsOptions } from "../vite.config.ts";

const day = 86_400_000;
const dirs: string[] = [];

function freshDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "device-https-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  delete process.env.VIBESTACK_DEVICE_HTTPS;
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("device https certificate", () => {
  test("a kept certificate is reused while it can serve and remade once it cannot", () => {
    process.env.VIBESTACK_DEVICE_HTTPS = "1";
    const dir = freshDir();
    const first = deviceHttpsOptions(dir);
    expect(first).toBeDefined();
    const kept = deviceHttpsOptions(dir);
    expect(kept?.cert.equals(first?.cert ?? Buffer.alloc(0))).toBe(true);
    expect(kept?.key.equals(first?.key ?? Buffer.alloc(0))).toBe(true);

    const validTo = Date.parse(new X509Certificate(first?.cert ?? "").validTo);
    const nearExpiry = deviceHttpsOptions(dir, validTo - 60_000);
    expect(nearExpiry?.cert.equals(first?.cert ?? Buffer.alloc(0))).toBe(false);
    expect(Date.parse(new X509Certificate(nearExpiry?.cert ?? "").validTo)).toBeGreaterThan(Date.now() + 6 * day);

    const afterExpiry = deviceHttpsOptions(dir, Date.now() + 8 * day);
    expect(afterExpiry?.cert.equals(first?.cert ?? Buffer.alloc(0))).toBe(false);
    expect(Date.parse(new X509Certificate(afterExpiry?.cert ?? "").validTo)).toBeGreaterThan(Date.now());

    const beforeValidity = deviceHttpsOptions(dir, Date.now() - day);
    expect(beforeValidity?.cert.equals(afterExpiry?.cert ?? Buffer.alloc(0))).toBe(false);

    fs.writeFileSync(path.join(dir, "cert.pem"), "garbage\n");
    const afterCorruption = deviceHttpsOptions(dir);
    expect(Date.parse(new X509Certificate(afterCorruption?.cert ?? "").validTo)).toBeGreaterThan(Date.now());

    const other = deviceHttpsOptions(freshDir());
    fs.writeFileSync(path.join(dir, "key.pem"), other?.key ?? "");
    const afterKeySwap = deviceHttpsOptions(dir);
    expect(afterKeySwap?.cert.equals(afterCorruption?.cert ?? Buffer.alloc(0))).toBe(false);
    expect(new X509Certificate(afterKeySwap?.cert ?? "").checkPrivateKey(createPrivateKey(afterKeySwap?.key ?? ""))).toBe(true);
  });
});
