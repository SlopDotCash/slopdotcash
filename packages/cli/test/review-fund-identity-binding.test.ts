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

describe('review-fund response identity binding (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"; spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
  async function buildFixture() {
    const kernel = await import("@repo/settlement/kernels/reviewFundReport");
    const { ordinaryFeeBase } = await import("@repo/settlement/kernels/fees");
    const fund = {
      fundId: "pilot-fund",
      projectId: "demo",
      sponsorName: "Acme Foundation",
      network: "base-sepolia",
      chain: "base",
      vault: "0x555555555555555555555555555555555555abcd",
      assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      assetDecimals: 6,
      createdAt: "2026-12-15T12:00:00.000Z",
    } as const;
    const period = "2027-01";
    const makeReceipt = (entry: Omit<Parameters<typeof kernel.computeReceiptSha256>[2], "receiptSha256">) => {
      const placeholder = { ...entry, receiptSha256: "0".repeat(64) };
      return { ...entry, receiptSha256: kernel.computeReceiptSha256(fund, period, placeholder) };
    };
    const receipts = [
      makeReceipt({
        sequence: 1,
        repository: "acme/demo",
        pullNumber: 1,
        outcome: "merged",
        decidedAt: "2027-01-05T10:00:00.000Z",
        authorLogin: "ext1",
        deciderGithubId: "101",
        deciderLogin: "alice",
        status: "paid",
        amountBase: "25000000",
      }),
      makeReceipt({
        sequence: 2,
        repository: "acme/demo",
        pullNumber: 2,
        outcome: "closed",
        decidedAt: "2027-01-06T10:00:00.000Z",
        authorLogin: "ext2",
        deciderGithubId: "101",
        deciderLogin: "alice",
        status: "paid",
        amountBase: "25000000",
      }),
    ];
    const baseReport = {
      schemaVersion: "1" as const,
      fund,
      period,
      termsSequence: 1,
      feePerDecisionBase: "25000000",
      maintainerCapBase: "50000000",
      monthlyBudgetBase: "75000000",
      totalPaidBase: "50000000",
      counts: { counted: 2, paid: 2, stoppedAtMaintainerCap: 0, stoppedAtFundBudget: 0, excluded: 0 },
      decisionsSha256: "b".repeat(64),
      reportSha256: "0".repeat(64),
      settledAt: "2027-02-01T12:00:00.000Z",
      receipts,
      nextAfter: null,
      payouts: [],
    };
    const reportSha256 = kernel.computeReportSha256(baseReport);
    const aliceFee = ordinaryFeeBase(50000000n);
    const payouts = [
      {
        githubUserId: "101",
        githubLogin: "alice",
        decisions: 2,
        paidDecisions: 2,
        grossBase: "50000000",
        feeBase: aliceFee.toString(),
        netBase: (50000000n - aliceFee).toString(),
        sourceDigest: kernel.computePayoutSourceDigest(fund.fundId, period, "101", "50000000", reportSha256),
        state: "paid" as const,
        paidTransaction: "0xpaidtx01",
      },
    ];
    const validReport = { ...baseReport, reportSha256, payouts };
    const secondReceipt = receipts[1];
    if (secondReceipt === undefined) throw new Error("expected second receipt");
    const validReceiptPayload = {
      schemaVersion: "1" as const,
      fund,
      period,
      reportSha256,
      receipt: secondReceipt,
    };
    return { kernel, fund, period, validReport, validReceiptPayload };
  }

  test("review-fund report fails verification when a self-consistent report belongs to another project, fund, or month", async () => {
    const { kernel, validReport } = await buildFixture();
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      res.setHeader("content-type", "application/json");
      if (url.pathname.startsWith("/api/v1/payments/projects/") && url.pathname.includes("/months/")) {
        res.end(JSON.stringify(validReport));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "not_found" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const originUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = os.tmpdir();

    try {
      for (const [args, expectedViolation] of [
        [["--project", "other-project", "--fund", "pilot-fund", "--month", "2027-01"], 'Report projectId "demo" does not match requested "other-project"'],
        [["--project", "demo", "--fund", "other-fund", "--month", "2027-01"], 'Report fundId "pilot-fund" does not match requested "other-fund"'],
        [["--project", "demo", "--fund", "pilot-fund", "--month", "2027-02"], 'Report period "2027-01" does not match requested "2027-02"'],
      ] as const) {
        const rec = createRecorder();
        expect(
          await runCli({
            argv: ["review-fund", "report", ...args, "--url", originUrl, "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        ).toBe(1);
        const parsed = JSON.parse(rec.out()) as {
          readonly ok: boolean;
          readonly data: {
            readonly ok: boolean;
            readonly checks: { readonly reportHash: boolean };
            readonly violations: readonly string[];
          };
        };
        expect(parsed.ok).toBe(false);
        expect(parsed.data.ok).toBe(false);
        expect(parsed.data.checks.reportHash).toBe(false);
        expect(parsed.data.violations).toContain(expectedViolation);
      }

      await expect(
        kernel.walkGivingReport({
          projectId: "demo",
          fundId: "pilot-fund",
          period: "2027-01",
          read: (pathname) => {
            if (!pathname.includes("after=")) {
              return Promise.resolve({ ...validReport, receipts: validReport.receipts.slice(0, 1), nextAfter: 1 });
            }
            return Promise.resolve({
              ...validReport,
              fund: { ...validReport.fund, projectId: "other-project" },
              receipts: validReport.receipts.slice(1),
              nextAfter: null,
            });
          },
        }),
      ).rejects.toThrow("Giving report changed across receipt pages");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("review-fund receipt fails verification when a self-consistent receipt belongs to another project, fund, month, or sequence", async () => {
    const { validReceiptPayload } = await buildFixture();
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      res.setHeader("content-type", "application/json");
      if (url.pathname.includes("/receipts/")) {
        res.end(JSON.stringify(validReceiptPayload));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "not_found" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const originUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = os.tmpdir();

    try {
      for (const [args, expectedViolation] of [
        [
          ["--project", "other-project", "--fund", "pilot-fund", "--month", "2027-01", "--sequence", "2"],
          'Receipt projectId "demo" does not match requested "other-project"',
        ],
        [
          ["--project", "demo", "--fund", "other-fund", "--month", "2027-01", "--sequence", "2"],
          'Receipt fundId "pilot-fund" does not match requested "other-fund"',
        ],
        [
          ["--project", "demo", "--fund", "pilot-fund", "--month", "2027-02", "--sequence", "2"],
          'Receipt period "2027-01" does not match requested "2027-02"',
        ],
        [
          ["--project", "demo", "--fund", "pilot-fund", "--month", "2027-01", "--sequence", "1"],
          "Receipt sequence 2 does not match requested 1",
        ],
      ] as const) {
        const rec = createRecorder();
        expect(
          await runCli({
            argv: ["review-fund", "receipt", ...args, "--url", originUrl, "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        ).toBe(1);
        const parsed = JSON.parse(rec.out()) as {
          readonly ok: boolean;
          readonly data: { readonly ok: boolean; readonly violations: readonly string[] };
        };
        expect(parsed.ok).toBe(false);
        expect(parsed.data.ok).toBe(false);
        expect(parsed.data.violations).toContain(expectedViolation);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("review-fund list rejects responses whose projectId or nested fund.projectId disagrees with --project", async () => {
    const { fund } = await buildFixture();
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      res.setHeader("content-type", "application/json");
      if (url.pathname === "/api/v1/payments/projects/other-project/review-funds") {
        res.end(JSON.stringify({ schemaVersion: "1", projectId: "demo", funds: [] }));
        return;
      }
      if (url.pathname === "/api/v1/payments/projects/mixed-project/review-funds") {
        res.end(
          JSON.stringify({
            schemaVersion: "1",
            projectId: "mixed-project",
            funds: [{ fund, currentTerms: null, months: [] }],
          }),
        );
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "not_found" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const originUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = os.tmpdir();

    try {
      const wrongTopProject = createRecorder();
      expect(
        await runCli({
          argv: ["review-fund", "list", "--project", "other-project", "--url", originUrl, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: wrongTopProject.io,
        }),
      ).toBe(1);
      const wrongTopParsed = JSON.parse(wrongTopProject.out()) as { readonly ok: boolean; readonly error: string };
      expect(wrongTopParsed.ok).toBe(false);
      expect(wrongTopParsed.error).toContain('projectId "demo" does not match requested "other-project"');

      const wrongEntryProject = createRecorder();
      expect(
        await runCli({
          argv: ["review-fund", "list", "--project", "mixed-project", "--url", originUrl, "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: wrongEntryProject.io,
        }),
      ).toBe(1);
      const wrongEntryParsed = JSON.parse(wrongEntryProject.out()) as { readonly ok: boolean; readonly error: string };
      expect(wrongEntryParsed.ok).toBe(false);
      expect(wrongEntryParsed.error).toContain('projectId "demo" does not match project "mixed-project"');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("review-fund human output prints FAILED and VIOLATION lines to stderr on verification failure, without duplicating them in --json mode", async () => {
    const { validReport, validReceiptPayload } = await buildFixture();
    const tamperedReport = { ...validReport, totalPaidBase: "50000001" };
    const tamperedReceiptPayload = {
      ...validReceiptPayload,
      receipt: { ...validReceiptPayload.receipt, amountBase: "25000001" },
    };
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      res.setHeader("content-type", "application/json");
      if (url.pathname.includes("/receipts/")) {
        res.end(JSON.stringify(tamperedReceiptPayload));
        return;
      }
      if (url.pathname.startsWith("/api/v1/payments/projects/") && url.pathname.includes("/months/")) {
        res.end(JSON.stringify(tamperedReport));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "not_found" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const originUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = os.tmpdir();
    const reportArgs = ["review-fund", "report", "--project", "demo", "--fund", "pilot-fund", "--month", "2027-01", "--url", originUrl];
    const receiptArgs = ["review-fund", "receipt", "--project", "demo", "--fund", "pilot-fund", "--month", "2027-01", "--sequence", "2", "--url", originUrl];

    try {
      const humanReport = createRecorder();
      expect(await runCli({ argv: reportArgs, commands, rootDir: scratch, cwd: scratch, io: humanReport.io })).toBe(1);
      expect(humanReport.err()).toContain("FAILED");
      expect(humanReport.err()).toContain("VIOLATION:");

      const humanReceipt = createRecorder();
      expect(await runCli({ argv: receiptArgs, commands, rootDir: scratch, cwd: scratch, io: humanReceipt.io })).toBe(1);
      expect(humanReceipt.err()).toContain("FAILED");
      expect(humanReceipt.err()).toContain("VIOLATION:");

      for (const args of [reportArgs, receiptArgs]) {
        const jsonRun = createRecorder();
        expect(
          await runCli({ argv: [...args, "--json"], commands, rootDir: scratch, cwd: scratch, io: jsonRun.io }),
        ).toBe(1);
        expect(jsonRun.err()).not.toContain("FAILED");
        expect(jsonRun.err()).not.toContain("VIOLATION:");
        const parsed = JSON.parse(jsonRun.out()) as {
          readonly ok: boolean;
          readonly data: { readonly ok: boolean; readonly violations: readonly string[] };
        };
        expect(parsed.ok).toBe(false);
        expect(parsed.data.ok).toBe(false);
        expect(parsed.data.violations.length).toBeGreaterThan(0);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
