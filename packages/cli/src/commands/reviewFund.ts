// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"; spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import { defineCommand } from "../runner.ts";
import { readJson } from "./publicRead.ts";
import { normalizeOrigin } from "./verifyLive.ts";

export const reviewFundCommand = defineCommand({
  name: "review-fund",
  summary: "Inspect and cryptographically verify public review fund giving reports and decision receipts",
  usage: "pnpm cli review-fund <list|report|receipt> --project <id> [--fund <id>] [--month <YYYY-MM>] [--sequence <n>] [--url <origin>] [--json]",
  flags: {
    project: {
      kind: "string",
      short: "p",
      description: "Project slug",
    },
    fund: {
      kind: "string",
      short: "f",
      description: "Review fund slug (required for report and receipt)",
    },
    month: {
      kind: "string",
      short: "m",
      description: "Settled UTC month YYYY-MM (required for report and receipt)",
    },
    sequence: {
      kind: "string",
      short: "s",
      description: "1-based receipt sequence number (required for receipt)",
    },
    url: {
      kind: "string",
      short: "u",
      description: "Origin whose public record is read (defaults to https://slop.cash)",
    },
  },
  run: async ({ flags, positionals }) => {
    const action = positionals[0];
    if (positionals.length > 1) {
      return { ok: false, message: `Unexpected positional argument "${positionals[1] ?? ""}".`, exitCode: 2 };
    }
    if (action !== "list" && action !== "report" && action !== "receipt") {
      return { ok: false, message: "Pass a subcommand: list, report, or receipt.", exitCode: 2 };
    }
    const origin = normalizeOrigin(flags.url ?? "https://slop.cash");
    if (origin === undefined) return { ok: false, message: `Invalid origin "${flags.url ?? ""}".`, exitCode: 2 };
    const project = flags.project?.trim() ?? "";
    if (project === "") return { ok: false, message: "Pass --project <id>.", exitCode: 2 };
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/u.test(project)) {
      return { ok: false, message: `Invalid project id "${project}".`, exitCode: 2 };
    }
    // Flags that do not apply to the subcommand are refused, not silently
    // dropped: a typo'd --fund/--month/--sequence the operator believed
    // was applied must not produce an unfiltered-looking success.
    if (action === "list") {
      if (flags.fund !== undefined) return { ok: false, message: "--fund does not apply to review-fund list.", exitCode: 2 };
      if (flags.month !== undefined) return { ok: false, message: "--month does not apply to review-fund list.", exitCode: 2 };
      if (flags.sequence !== undefined) return { ok: false, message: "--sequence does not apply to review-fund list.", exitCode: 2 };
    }
    if (action === "report" && flags.sequence !== undefined) {
      return { ok: false, message: "--sequence does not apply to review-fund report.", exitCode: 2 };
    }

    const kernel = await import("@repo/settlement/kernels/reviewFundReport");
    try {
      if (action === "list") {
        const listed = kernel.parseProjectReviewFunds(
          await readJson(origin, kernel.reviewFundsListPath(project)),
          { projectId: project },
        );
        const lines = listed.funds.length === 0
          ? [`Project ${listed.projectId}: no sponsor-funded review funds configured.`]
          : [
              `Project ${listed.projectId}: ${String(listed.funds.length)} review fund(s)`,
              ...listed.funds.map((entry) => {
                const terms = entry.currentTerms;
                const decimals = entry.fund.assetDecimals;
                const termsText = terms === null
                  ? "no active terms"
                  : `fee ${kernel.formatFundAmount(terms.feePerDecisionBase, decimals)}, cap ${kernel.formatFundAmount(terms.maintainerCapBase, decimals)}, budget ${kernel.formatFundAmount(terms.monthlyBudgetBase, decimals)} (from ${terms.effectiveFromPeriod})`;
                return `  ${entry.fund.fundId} (${entry.fund.sponsorName}, ${entry.fund.network}): ${termsText}; ${String(entry.months.length)} settled month(s)`;
              }),
            ];
        return { ok: true, data: listed, lines };
      }

      const fund = flags.fund?.trim() ?? "";
      const month = flags.month?.trim() ?? "";
      if (fund === "") return { ok: false, message: "Pass --fund <id>.", exitCode: 2 };
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/u.test(fund)) {
        return { ok: false, message: `Invalid review fund id "${fund}".`, exitCode: 2 };
      }
      if (month === "") return { ok: false, message: "Pass --month <YYYY-MM>.", exitCode: 2 };
      const calendar = await import("@repo/settlement/kernels/calendar");
      if (calendar.parsePeriod(month) === undefined) {
        return { ok: false, message: `Invalid month "${month}". Pass --month as a month written YYYY-MM.`, exitCode: 2 };
      }

      if (action === "report") {
        const report = await kernel.walkGivingReport({
          projectId: project,
          fundId: fund,
          period: month,
          read: (pathname) => readJson(origin, pathname),
        });
        const verified = kernel.verifyGivingReport(report, { projectId: project, fundId: fund, period: month });
        const decimals = report.fund.assetDecimals;
        const lines = [
          `Review fund ${report.fund.fundId} (${report.fund.sponsorName}), ${report.period} on ${report.fund.projectId}: ${verified.ok ? "VERIFIED" : "FAILED"}`,
          `  terms #${String(report.termsSequence)}: fee ${kernel.formatFundAmount(report.feePerDecisionBase, decimals)}, cap ${kernel.formatFundAmount(report.maintainerCapBase, decimals)}, budget ${kernel.formatFundAmount(report.monthlyBudgetBase, decimals)}`,
          `  total paid: ${kernel.formatFundAmount(report.totalPaidBase, decimals)} across ${String(report.counts.paid)}/${String(report.counts.counted)} decisions (capped ${String(report.counts.stoppedAtMaintainerCap)}, budget-stopped ${String(report.counts.stoppedAtFundBudget)}, excluded ${String(report.counts.excluded)})`,
          `  report sha256: ${report.reportSha256}`,
          ...report.payouts.map((payout) =>
            `  payout @${payout.githubLogin} (${payout.githubUserId}): ${String(payout.paidDecisions)}/${String(payout.decisions)} paid, gross ${kernel.formatFundAmount(payout.grossBase, decimals)}, state ${payout.state}`),
          ...verified.violations.map((violation) => `  VIOLATION: ${violation}`),
        ];
        if (!verified.ok) {
          return { ok: false, message: `Giving report verification failed (${String(verified.violations.length)} violation(s)).`, data: verified, exitCode: 1 };
        }
        return { ok: true, data: verified, lines };
      }

      const rawSeq = flags.sequence?.trim() ?? "";
      if (!/^[1-9][0-9]{0,9}$/u.test(rawSeq)) return { ok: false, message: "Pass --sequence as a positive integer.", exitCode: 2 };
      const sequence = Number(rawSeq);
      const payload = kernel.parseDecisionReceipt(await readJson(origin, kernel.reviewFundReceiptPath(project, fund, month, sequence)));
      const verified = kernel.verifyDecisionReceipt(payload, { projectId: project, fundId: fund, period: month, sequence });
      const decimals = payload.fund.assetDecimals;
      const receipt = payload.receipt;
      const lines = [
        `Receipt #${String(receipt.sequence)} for ${payload.fund.fundId} (${payload.period}): ${verified.ok ? "VERIFIED" : "FAILED"}`,
        `  ${receipt.repository}#${String(receipt.pullNumber)} (${receipt.outcome}) by @${receipt.deciderLogin} on @${receipt.authorLogin}'s PR`,
        `  status ${receipt.status}, amount ${kernel.formatFundAmount(receipt.amountBase, decimals)}, sha256 ${receipt.receiptSha256}`,
        ...verified.violations.map((violation) => `  VIOLATION: ${violation}`),
      ];
      if (!verified.ok) {
        return { ok: false, message: `Receipt verification failed (${String(verified.violations.length)} violation(s)).`, data: verified, exitCode: 1 };
      }
      return { ok: true, data: verified, lines };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error), exitCode: 1 };
    }
  },
});
