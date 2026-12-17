import { createServer, type Server } from "node:http";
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

describe("usd-invoice flags that do not apply to the action", () => {
  test("refuses inapplicable flags with exit code 2 before any request", async () => {
    let requests = 0;
    const server: Server = createServer((req, res) => {
      requests += 1;
      req.resume();
      const routes: Readonly<Record<string, unknown>> = {
        "/api/v1/operator/usd-invoices": { invoices: [] },
        "/api/v1/operator/usd-invoices/7": { invoice: { id: 7, invoiceNumber: "INV-7", projectId: "demo", funderName: "Demo", amountCents: 100, status: "issued" }, events: [] },
        "/api/v1/operator/usd-invoices/7/void": {},
        "/api/v1/payments/projects/demo/invoice-attributions": { attributions: [] },
        "/api/v1/payments/projects/demo/deposits": { deposits: [] },
      };
      const payload = routes[req.url ?? ""];
      res.writeHead(payload === undefined ? 404 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload ?? {}));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const cookie = ["--cookie", "slop_session=test-cookie"];
    const run = async (argv: readonly string[]) => {
      const rec = createRecorder();
      const code = await runCli({ argv: [...argv], commands, rootDir: os.tmpdir(), cwd: os.tmpdir(), io: rec.io });
      return { code, out: rec.out() };
    };
    try {
      for (const [argv, flag] of [
        [["usd-invoice", "list", "--url", origin, ...cookie, "--id", "7", "--json"], "--id"],
        [["usd-invoice", "inspect", "--url", origin, ...cookie, "--id", "7", "--status", "issued", "--json"], "--status"],
        [["usd-invoice", "attributions", "--url", origin, "--project", "demo", "--status", "issued", "--json"], "--status"],
        [["usd-invoice", "void", "--url", origin, ...cookie, "--id", "7", "--payment-ref", "secret-ref", "--json"], "--payment-ref"],
      ] as const) {
        const before = requests;
        const result = await run(argv);
        expect(result.code).toBe(2);
        expect(result.out).toContain(flag);
        expect(result.out).not.toContain("secret-ref");
        expect(requests).toBe(before);
      }
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  test("still lists, inspects, and reads attributions with only their own flags", async () => {
    const server: Server = createServer((req, res) => {
      req.resume();
      const routes: Readonly<Record<string, unknown>> = {
        "/api/v1/operator/usd-invoices": { invoices: [] },
        "/api/v1/operator/usd-invoices/7": { invoice: { id: 7, invoiceNumber: "INV-7", projectId: "demo", funderName: "Demo", amountCents: 100, status: "issued" }, events: [] },
        "/api/v1/payments/projects/demo/invoice-attributions": { attributions: [] },
        "/api/v1/payments/projects/demo/deposits": { deposits: [] },
      };
      const payload = routes[req.url ?? ""];
      res.writeHead(payload === undefined ? 404 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload ?? {}));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const cookie = ["--cookie", "slop_session=test-cookie"];
    const run = async (argv: readonly string[]) => {
      const rec = createRecorder();
      return runCli({ argv: [...argv], commands, rootDir: os.tmpdir(), cwd: os.tmpdir(), io: rec.io });
    };
    try {
      expect(await run(["usd-invoice", "list", "--url", origin, ...cookie, "--json"])).toBe(0);
      expect(await run(["usd-invoice", "inspect", "--url", origin, ...cookie, "--id", "7", "--json"])).toBe(0);
      expect(await run(["usd-invoice", "attributions", "--url", origin, "--project", "demo", "--json"])).toBe(0);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
