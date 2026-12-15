import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

describe("usd-invoice flags that do not take effect for the subcommand", () => {
  test('refuses a flag the subcommand ignores before any request, without echoing secrets (spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds")', async () => {
    let hits = 0;
    const server = createServer((req, res) => {
      hits += 1;
      req.resume();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ invoices: [] }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as AddressInfo;
    const origin = `http://127.0.0.1:${String(address.port)}`;
    const scratch = os.tmpdir();
    const secretCookie = "slop_session=unused-flag-secret-cookie";
    const secretRef = "unused-flag-secret-payment-ref";

    try {
      for (const [argv, flag] of [
        [["usd-invoice", "void", "--url", origin, "--cookie", secretCookie, "--id", "9", "--amount-cents", "500", "--json"], "--amount-cents"],
        [["usd-invoice", "attributions", "--url", origin, "--project", "eliza", "--cookie", secretCookie, "--json"], "--cookie"],
        [["usd-invoice", "list", "--url", origin, "--cookie", secretCookie, "--payment-ref", secretRef, "--json"], "--payment-ref"],
        [["usd-invoice", "issue", "--url", origin, "--cookie", secretCookie, "--status", "issued", "--json"], "--status"],
      ] as const) {
        const rec = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io })).toBe(2);
        expect(rec.out()).toContain(`${flag} does not take effect for usd-invoice ${argv[1] ?? ""}.`);
        expect(rec.out()).not.toContain(secretCookie);
        expect(rec.out()).not.toContain(secretRef);
        expect(rec.err()).not.toContain(secretCookie);
        expect(rec.err()).not.toContain(secretRef);
      }
      expect(hits).toBe(0);

      const rec = createRecorder();
      expect(
        await runCli({
          argv: ["usd-invoice", "list", "--url", origin, "--cookie", secretCookie, "--project", "eliza", "--status", "issued", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(0);
      expect(hits).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
