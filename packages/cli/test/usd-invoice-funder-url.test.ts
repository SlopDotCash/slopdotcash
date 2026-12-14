// spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import { describe, expect, test } from "vitest";
import { commands, runCli } from "../src/index.ts";

describe("usd-invoice issue --funder-url", () => {
  test("posts the canonical funder URL and refuses invisible, bidi, backslash and extra-slash URLs before any request", async () => {
    const posted: unknown[] = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        posted.push(body);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: 7, status: "Issued" }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = os.tmpdir();
    const issue = (funderUrl: string) =>
      runCli({
        argv: ["usd-invoice", "issue", "--url", origin, "--cookie", "slop_session=operator", "--id", "7", "--invoice-number", "INV-2026-0007", "--project", "eliza", "--programme", "sponsor-programme", "--funder-name", "Acme Foundation", "--funder-url", funderUrl, "--amount-cents", "500000", "--gap-limit-seconds", "86400", "--json"],
        commands,
        rootDir: scratch,
        cwd: scratch,
        io: { writeOut: () => undefined, writeErr: () => undefined },
      });

    try {
      expect(await issue("HTTPS://ACME.example:443/Docs?q=1#Top")).toBe(0);
      expect(await issue("https://acme.example")).toBe(0);
      expect(posted.map((body) => (body as { readonly funderUrl: unknown }).funderUrl)).toEqual(["https://acme.example/Docs?q=1#Top", "https://acme.example"]);

      for (const refused of [
        "https://exa\u200bmple.com/",
        "https://example.com/\u202etxt",
        "https://user:pass@example.com/",
        "https://example.com\\docs",
        "https://a.com\\@b.com/x",
        "https:///example.com/x",
      ]) {
        expect(await issue(refused)).toBe(2);
      }
      expect(posted).toHaveLength(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
