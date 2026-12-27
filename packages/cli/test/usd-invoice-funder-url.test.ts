import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

const root = path.resolve(import.meta.dirname, "../../..");

function recorder(): { readonly io: CliIo; readonly err: () => string } {
  const stderr: string[] = [];
  return { io: { writeOut: () => undefined, writeErr: (text) => { stderr.push(text); } }, err: () => stderr.join("") };
}

describe("usd-invoice --funder-url", () => {
  test("a non-public funder URL is refused before the operator API is called", async () => {
    for (const funderUrl of [
      "https://localhost/acme",
      "https://127.0.0.1/acme",
      "https://10.0.0.5/acme",
      "https://192.168.1.5/acme",
      "https://[::1]/acme",
      "https://[fe80::1]/acme",
      "https://[::ffff:7f00:1]/acme",
      "https://intranet.local/acme",
      "https://[::7f00:1]/acme",
      "https://[64:ff9b::7f00:1]/acme",
      "https://[64:ff9b:1::7f00:1]/acme",
      "https://[::ffff:0:7f00:1]/acme",
      "https://[ff02::1]/acme",
      "https://[2001:db8::1]/acme",
      "https://[100::1]/acme",
      "https://metadata.internal/acme",
      "https://router.home.arpa/acme",
    ]) {
      const rec = recorder();
      const code = await runCli({
        argv: ["usd-invoice", "issue", "--cookie", "session=test", "--id", "7", "--invoice-number", "INV-1", "--project", "eliza", "--programme", "sponsor", "--funder-name", "Acme", "--funder-url", funderUrl, "--amount-cents", "100", "--gap-limit-seconds", "60"],
        commands,
        rootDir: root,
        cwd: root,
        io: rec.io,
      });
      expect(code, funderUrl).toBe(2);
      expect(rec.err(), funderUrl).toContain("--funder-url must be a valid public https:// URL");
    }
  });
});
