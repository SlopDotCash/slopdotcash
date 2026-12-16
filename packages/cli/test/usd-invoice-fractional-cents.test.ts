import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

describe("usd-invoice list amount", () => {
  test("a fractional or negative amountCents reads as unknown, not rounded dollars", async () => {
    const server = createServer((req, res) => {
      req.resume();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ invoices: [
        { id: 1, invoiceNumber: "A", projectId: "p", funderName: "F", amountCents: 1050.5, status: "issued" },
        { id: 2, invoiceNumber: "B", projectId: "p", funderName: "F", amountCents: -500, status: "issued" },
        { id: 3, invoiceNumber: "C", projectId: "p", funderName: "F", amountCents: 1050, status: "issued" },
      ] }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const address = server.address() as AddressInfo;
      const stdout: string[] = [];
      const io: CliIo = { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined };
      const code = await runCli({
        argv: ["usd-invoice", "list", "--url", `http://127.0.0.1:${String(address.port)}`, "--cookie", "slop_session=test"],
        commands, rootDir: os.tmpdir(), cwd: os.tmpdir(), io,
      });
      expect(code).toBe(0);
      const out = stdout.join("");
      expect(out).not.toContain("$10.51");
      expect(out).not.toContain("$-5.00");
      expect(out).toContain("$10.50 USD");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
