import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

describe("usd-invoice funder URL validation", () => {
  test("refuses a funder URL with embedded whitespace the URL parser would silently strip, before any request", async () => {
    let serverHits = 0;
    const server = createServer((req, res) => {
      serverHits += 1;
      req.resume();
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: 7, invoiceNumber: "INV-7", status: "issued" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as AddressInfo;
    const originUrl = `http://127.0.0.1:${String(address.port)}`;
    const scratch = os.tmpdir();

    try {
      for (const badUrl of ["https://exa\tmple.com/funder", "https://example.com/a b", "https://example.com\\funder"]) {
        const rec = createRecorder();
        const code = await runCli({
          argv: [
            "usd-invoice",
            "issue",
            "--url",
            originUrl,
            "--cookie",
            "slop_session=test-operator-cookie",
            "--id",
            "7",
            "--invoice-number",
            "INV-7",
            "--project",
            "slopdotcash",
            "--programme",
            "treasury",
            "--funder-name",
            "Example Funder",
            "--funder-url",
            badUrl,
            "--amount-cents",
            "1000",
            "--gap-limit-seconds",
            "86400",
            "--json",
          ],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        });
        expect(code).toBe(2);
        expect(rec.out()).toContain("--funder-url must be a valid https:// URL");
      }
      expect(serverHits).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
