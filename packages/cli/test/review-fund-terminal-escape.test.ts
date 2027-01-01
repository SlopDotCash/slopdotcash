// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"; spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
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

describe('review-fund human output terminal safety (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision")', () => {
  test("review-fund list strips terminal escapes and line breaks from a remote sponsor name in text mode, and keeps it exact in JSON", async () => {
    const esc = "\u001b";
    const sponsorName = `Acme${esc}]8;;https://evil.example${esc}\\click${esc}]8;;${esc}\\ ${esc}[2K\rFAKE VERIFIED\n  total paid: 999`;
    const listed = {
      schemaVersion: "1",
      projectId: "demo",
      funds: [
        {
          fund: {
            fundId: "pilot-fund",
            projectId: "demo",
            sponsorName,
            network: "base-sepolia",
            chain: "base",
            vault: "0x555555555555555555555555555555555555abcd",
            assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
            assetDecimals: 6,
            createdAt: "2026-12-15T12:00:00.000Z",
          },
          currentTerms: null,
          months: [],
        },
      ],
    };
    const server = createServer((req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(listed));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const originUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = os.tmpdir();
    try {
      const text = createRecorder();
      expect(
        await runCli({ argv: ["review-fund", "list", "--project", "demo", "--url", originUrl], commands, rootDir: scratch, cwd: scratch, io: text.io }),
      ).toBe(0);
      expect(text.out()).not.toContain(esc);
      expect(text.out()).not.toContain("\r");
      expect(text.out().split("\n")).toHaveLength(3);
      expect(text.out()).toContain("pilot-fund (Acme");
      const json = createRecorder();
      expect(
        await runCli({ argv: ["review-fund", "list", "--project", "demo", "--url", originUrl, "--json"], commands, rootDir: scratch, cwd: scratch, io: json.io }),
      ).toBe(0);
      const parsed = JSON.parse(json.out()) as { readonly data: { readonly funds: readonly { readonly fund: { readonly sponsorName: string } }[] } };
      expect(parsed.data.funds[0]?.fund.sponsorName).toBe(sponsorName);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
