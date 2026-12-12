import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineCommand } from "../runner.ts";
import { inBatches, maxPublicJsonBytes, readJson, readText } from "./publicRead.ts";
import { normalizeOrigin } from "./verifyLive.ts";

const maxShardBytes = 8 * 1024 * 1024;
const maxLeaderboardBytes = 64 * 1024 * 1024;
const maxRevisionListBytes = 64 * 1024 * 1024;

function rate(bps: number | null): string {
  return bps === null ? "no decided pull request" : `${(bps / 100).toFixed(2)}% merged`;
}

function resolveLocalTarget(cwd: string, file: string): string {
  if (path.isAbsolute(file) || cwd === "") {
    return file;
  }
  return cwd.endsWith(path.sep) || cwd.endsWith("/") ? `${cwd}${file}` : `${cwd}${path.sep}${file}`;
}

export function readLocalFile(
  cwd: string,
  flag: string,
  file: string,
  maxBytes: number,
): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly message: string; readonly exitCode: 2 } {
  const target = resolveLocalTarget(cwd, file);
  try {
    if (process.platform === "win32") {
      for (let index = path.parse(target).root.length; index < target.length; index += 1) {
        if ((target[index] === "/" || target[index] === "\\") && !fs.statSync(target.slice(0, index)).isDirectory()) {
          return { ok: false, message: `${flag} path "${file}" was not found.`, exitCode: 2 };
        }
      }
    }
    if (!fs.statSync(target).isFile()) {
      return { ok: false, message: `${flag} path "${file}" is not a file.`, exitCode: 2 };
    }
    const fd = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
    try {
      const stats = fs.fstatSync(fd);
      if (!stats.isFile()) {
        return { ok: false, message: `${flag} path "${file}" is not a file.`, exitCode: 2 };
      }
      const tooLarge = {
        ok: false,
        message: `${flag} path "${file}" is larger than ${String(maxBytes)} bytes.`,
        exitCode: 2,
      } as const;
      if (stats.size > maxBytes) return tooLarge;
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      for (;;) {
        const chunk = Buffer.alloc(64 * 1024);
        const read = fs.readSync(fd, chunk, 0, chunk.length, null);
        if (read === 0) break;
        totalBytes += read;
        if (totalBytes > maxBytes) return tooLarge;
        chunks.push(chunk.subarray(0, read));
      }
      return { ok: true, text: Buffer.concat(chunks, totalBytes).toString("utf8") };
    } finally {
      fs.closeSync(fd);
    }
  } catch (error: unknown) {
    const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : undefined;
    const reason = code === "ENOENT" || code === "ENOTDIR" ? "was not found" : code === "EISDIR" ? "is not a file" : "could not be read";
    return { ok: false, message: `${flag} path "${file}" ${reason}.`, exitCode: 2 };
  }
}

export const seasonTableCommand = defineCommand({
  name: "season-table",
  summary: "Rebuild a season's table by accepted-work Points, and by model and client, from slop.cash's public record",
  usage: "pnpm cli season-table --season <id> [--url <origin>] [--seasons <path>] [--leaderboard <path>] [--json]",
  flags: {
    season: {
      kind: "string",
      short: "s",
      description: "Id of the season in the seasons file",
    },
    url: {
      kind: "string",
      short: "u",
      description: "Origin whose public record is read (defaults to https://slop.cash)",
    },
    seasons: {
      kind: "string",
      description: "Read the seasons from this file instead of <origin>/seasons.json",
    },
    leaderboard: {
      kind: "string",
      description: "Read a saved leaderboard snapshot from this file instead of <origin>/data/leaderboard.json",
    },
  },
  run: async ({ flags, positionals }, ctx) => {
    if (positionals.length > 0) {
      return { ok: false, message: `Unexpected positional argument "${positionals[0] ?? ""}". Pass --season <id> instead.`, exitCode: 2 };
    }
    if (flags.season !== undefined && flags.season.trim() === "") return { ok: false, message: "Pass --season <id>.", exitCode: 2 };
    if (flags.seasons !== undefined && flags.seasons.trim() === "") return { ok: false, message: "--seasons must not be empty.", exitCode: 2 };
    if (flags.leaderboard !== undefined && flags.leaderboard.trim() === "") return { ok: false, message: "--leaderboard must not be empty.", exitCode: 2 };
    const origin = normalizeOrigin(flags.url ?? "https://slop.cash");
    if (origin === undefined) return { ok: false, message: `Invalid origin "${flags.url ?? ""}".`, exitCode: 2 };
    if (flags.season === undefined) return { ok: false, message: "Pass --season <id>.", exitCode: 2 };
    let localSeasonsText: string | undefined;
    if (flags.seasons !== undefined) {
      const read = readLocalFile(ctx.cwd, "--seasons", flags.seasons, maxPublicJsonBytes);
      if (!read.ok) return read;
      localSeasonsText = read.text;
    }
    let localLeaderboardText: string | undefined;
    if (flags.leaderboard !== undefined) {
      const read = readLocalFile(ctx.cwd, "--leaderboard", flags.leaderboard, maxLeaderboardBytes);
      if (!read.ok) return read;
      localLeaderboardText = read.text;
    }
    const kernel = await import("@repo/points/kernels/seasons");
    const { clientKey, exactModelKey } = await import("@repo/frontend/projections/modelIdentity");
    try {
      const season = kernel.seasonNamed(
        kernel.parseSeasons(localSeasonsText === undefined ? await readJson(origin, kernel.seasonsPath) : (JSON.parse(localSeasonsText) as unknown)),
        flags.season,
      );
      const published = kernel.revisionsToRead(season, await readJson(origin, kernel.revisionsPath, maxRevisionListBytes));
      const admissions = await inBatches(published, async (row) => kernel.admissionOf(row, await readJson(origin, kernel.revisionReceiptPath(row))));
      const readJournal = async (suffix: string) => {
        const index = kernel.journalIndex(await readJson(origin, `${kernel.journalIndexPath}${suffix}`));
        return { index, revisions: await kernel.journalRevisions(index, await inBatches(index.shards, (shard) => readText(origin, `${shard.path}${suffix}`, maxShardBytes))) };
      };
      const { index, revisions } = await readJournal("").catch(async () => readJournal(`?snapshot=${randomUUID()}`));
      const snapshot = localLeaderboardText === undefined ? await readJson(origin, kernel.leaderboardPath, maxLeaderboardBytes) : (JSON.parse(localLeaderboardText) as unknown);
      const table = kernel.seasonTable({ season, admissions, index, revisions, outcomes: kernel.seasonOutcomes(snapshot, { model: exactModelKey, client: clientKey }) });
      const tools = (title: string, rows: typeof table.tools.models) => [
        `  ${title}:`,
        ...rows.map((row) => `    ${String(row.rank)}. ${row.name} ${String(row.points)} Points, ${String(row.merged)} merged of ${String(row.decided)} decided (${rate(row.mergeRateBps)}), ${String(row.opened)} opened`),
      ];
      const lines = [
        `Season ${table.season.id} "${table.season.theme}", ${table.season.fromMonth} to ${table.season.throughMonth}, Points journal of ${table.journal.generatedAt} (${String(table.journal.revisionCount)} revisions)`,
        ...table.projects.map((project) => `  ${project.projectId} from revision ${String(project.revision)}: ${project.countedMonths.length === 0 ? "not opted in, contributes nothing" : `counted in ${project.countedMonths.join(", ")}`}`),
        ...table.members.map((member) => `  ${String(member.rank)}. ${member.actor.login} ${String(member.points)} Points`),
        `  models and clients: ${table.tools.coverage.replace("Coverage", "").toLowerCase()}, snapshot ${table.tools.snapshotGeneratedAt} covering ${table.tools.window.from} to ${table.tools.window.to}`,
        ...tools("models", table.tools.models),
        ...tools("clients", table.tools.clients),
      ];
      return { ok: true, data: table, lines };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error), exitCode: 1 };
    }
  },
});
