import fs from "node:fs";
import path from "node:path";
import type { CliContext, CommandResult } from "../runner.ts";
import { buildDelegatedArgs, runDelegatedTool } from "./delegate.ts";

interface QaFlags {
  readonly changed: boolean;
  readonly base: string | undefined;
  readonly story: string | undefined;
  readonly all: boolean;
  readonly "no-cache": boolean;
  readonly summary: boolean;
  readonly status: string | undefined;
  readonly evidence: string | undefined;
  readonly note: string | undefined;
  readonly branch: string | undefined;
}

export async function runQa(
  { flags, positionals }: { readonly flags: QaFlags; readonly positionals: readonly string[] },
  ctx: CliContext,
): Promise<CommandResult> {
  if (positionals[0] !== undefined && positionals[0].trim() === "") {
    return { ok: false, message: "Subcommand must not be empty.", exitCode: 2 };
  }
  if (positionals.length > 2) {
    return { ok: false, message: `Unexpected positional argument "${positionals[2] ?? ""}".`, exitCode: 2 };
  }
  if (positionals[1] !== undefined && positionals[1].trim() === "") {
    return { ok: false, message: "Target directory must not be empty.", exitCode: 2 };
  }
  for (const [name, value] of [
    ["--base", flags.base],
    ["--story", flags.story],
    ["--status", flags.status],
    ["--evidence", flags.evidence],
    ["--note", flags.note],
    ["--branch", flags.branch],
  ] as const) {
    if (value !== undefined && value.trim() === "") {
      return { ok: false, message: `${name} must not be empty.`, exitCode: 2 };
    }
  }
  if (flags.base !== undefined && flags.base.trim().startsWith("-")) {
    return { ok: false, message: '--base must not start with "-".', exitCode: 2 };
  }
  const resolvedPositionals =
    positionals[0] !== undefined && positionals[1] !== undefined
      ? [positionals[0], path.resolve(ctx.cwd, positionals[1])]
      : positionals;
  const evidence =
    flags.evidence === undefined || fs.existsSync(path.resolve(ctx.cwd, flags.evidence))
      ? flags.evidence
      : flags.evidence.trim();
  const { runQaCommand } = await import("vibestack/qa");
  const args = buildDelegatedArgs({
    positionals: resolvedPositionals,
    strings: [
      ["--base", flags.base],
      ["--story", flags.story],
      ["--status", flags.status?.trim()],
      ["--evidence", evidence],
      ["--note", flags.note?.trim()],
      ["--branch", flags.branch],
    ],
    booleans: [
      ["--changed", flags.changed],
      ["--all", flags.all],
      ["--no-cache", flags["no-cache"]],
      ["--summary", flags.summary],
    ],
    json: ctx.json,
  });
  return runDelegatedTool("qa", resolvedPositionals, args, ctx, runQaCommand);
}
