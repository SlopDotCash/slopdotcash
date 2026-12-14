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

describe("usd-invoice response shape", () => {
  test("wrong-shape HTTP 200 payloads fail instead of reading as empty success", async () => {
    let malformed = true;
    const server = createServer((req, res) => {
      req.resume();
      res.writeHead(200, { "content-type": "application/json" });
      if (malformed) {
        res.end(JSON.stringify({}));
        return;
      }
      if (req.url === "/api/v1/operator/usd-invoices") res.end(JSON.stringify({ invoices: [] }));
      else if (req.url === "/api/v1/operator/usd-invoices/42") res.end(JSON.stringify({ invoice: { id: 42 }, events: [] }));
      else if (req.url?.endsWith("/invoice-attributions")) res.end(JSON.stringify({ attributions: [], servedAt: null }));
      else if (req.url?.endsWith("/deposits")) res.end(JSON.stringify({ deposits: [] }));
      else res.end(JSON.stringify({}));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = os.tmpdir();
    const run = async (argv: readonly string[]) => {
      const rec = createRecorder();
      const code = await runCli({ argv: [...argv], commands, rootDir: scratch, cwd: scratch, io: rec.io });
      return { code, out: rec.out() };
    };
    try {
      for (const argv of [
        ["usd-invoice", "list", "--url", origin, "--cookie", "slop_session=test", "--json"],
        ["usd-invoice", "inspect", "--url", origin, "--cookie", "slop_session=test", "--id", "42", "--json"],
        ["usd-invoice", "attributions", "--url", origin, "--project", "demo", "--json"],
      ]) {
        const result = await run(argv);
        expect(result.code).toBe(1);
        expect(result.out).toContain("unexpected response shape");
      }
      malformed = false;
      for (const argv of [
        ["usd-invoice", "list", "--url", origin, "--cookie", "slop_session=test", "--json"],
        ["usd-invoice", "inspect", "--url", origin, "--cookie", "slop_session=test", "--id", "42", "--json"],
        ["usd-invoice", "attributions", "--url", origin, "--project", "demo", "--json"],
      ]) {
        const result = await run(argv);
        expect(result.code).toBe(0);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
