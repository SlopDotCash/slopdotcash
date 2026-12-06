import fs from "node:fs";
import path from "node:path";
import { defineCommand } from "../runner.ts";
import { inBatches, readJson } from "./publicRead.ts";
import { normalizeOrigin } from "./verifyLive.ts";

function usd(microDollars: number): string {
  return (microDollars / 1_000_000).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function yesNo(kept: boolean): string {
  return kept ? "kept" : "BROKEN";
}

function checkText(check: "Kept" | "Broken" | "Unknown"): string {
  return check === "Broken" ? "BROKEN" : check.toLowerCase();
}

export const treasuryReportCommand = defineCommand({
  name: "treasury-report",
  summary: "Rebuild the monthly report of treasury-funded pools from slop.cash's public record",
  usage: "pnpm cli treasury-report --month <YYYY-MM> [--url <origin>] [--registry <path>] [--json]",
  flags: {
    month: {
      kind: "string",
      short: "m",
      description: "Reward month to report, YYYY-MM",
    },
    url: {
      kind: "string",
      short: "u",
      description: "Origin whose public record is read (defaults to https://slop.cash)",
    },
    registry: {
      kind: "string",
      description: "Read the treasury pool registry from this file instead of <origin>/treasury-pools.json",
    },
  },
  run: async ({ flags }, ctx) => {
    if (flags.registry !== undefined && flags.registry.trim() === "") return { ok: false, message: "--registry must not be empty.", exitCode: 2 };
    const origin = normalizeOrigin(flags.url ?? "https://slop.cash");
    if (origin === undefined) return { ok: false, message: `Invalid origin "${flags.url ?? ""}".`, exitCode: 2 };
    const kernel = await import("@repo/settlement/kernels/treasuryReport");
    const calendar = await import("@repo/settlement/kernels/calendar");
    if (flags.month === undefined || calendar.parsePeriod(flags.month) === undefined) return { ok: false, message: "Pass --month as a month written YYYY-MM.", exitCode: 2 };
    try {
      const month = kernel.reportMonth(flags.month);
      const registry = kernel.parseTreasuryRegistry(
        flags.registry === undefined
          ? await readJson(origin, kernel.treasuryRegistryPath)
          : (JSON.parse(fs.readFileSync(path.resolve(ctx.cwd, flags.registry), "utf8")) as unknown),
      );
      const projects = kernel.reportProjects(registry, await readJson(origin, kernel.poolFundingPath));
      const deposits = await inBatches(projects, (projectId) => kernel.walkDeposits({ registry, month, projectId, read: (pathname) => readJson(origin, pathname) }));
      const report = kernel.treasuryReport({ registry, month, deposits, cycleIndex: await readJson(origin, kernel.cycleIndexPath) });
      const lines = [
        `Treasury-funded pools, ${report.month}: programme ${report.firstMonth === null ? "not started" : `month ${String(report.programmeMonth)} from ${report.firstMonth}`}${report.complete ? "" : `, INCOMPLETE: ${String(report.unpricedTreasury)} treasury deposits in unpriced assets`}`,
        ...report.pools.map((pool) =>
          `  ${pool.project}${pool.team ? " [team]" : ""} ${pool.basis}${pool.inRotation ? "" : " out of rotation"}: treasury ${usd(pool.treasuryMicro)}, outside ${usd(pool.outsideMicro)}, insiders ${usd(pool.insiderMicro)}, awarded ${usd(pool.awardedMicro)}, claimed ${usd(pool.claimedMicro)}, rotation ${yesNo(pool.rotationKept)}, match ${yesNo(pool.matchKept)}${pool.unpriced > 0 ? `, ${String(pool.unpriced)} unpriced deposits not counted` : ""}`),
        `  month: treasury ${usd(report.treasuryMicro)}, outside ${usd(report.outsideMicro)}, awarded ${usd(report.awardedMicro)}, claimed ${usd(report.claimedMicro)} USD`,
        `  to date: treasury ${usd(report.treasuryToDateMicro)}, team ${usd(report.teamToDateMicro)}, outside ${usd(report.outsideToDateMicro)}, awarded ${usd(report.awardedToDateMicro)}, claimed ${usd(report.claimedToDateMicro)} USD`,
        `  budget ${checkText(report.budget)}, team share ${checkText(report.teamShare)}, treasury outside the registry ${usd(report.strayMicro)} USD, rules ${checkText(report.rules)}, six-month test ${report.verdict.toLowerCase()}`,
      ];
      return { ok: true, data: report, lines };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error), exitCode: 1 };
    }
  },
});
