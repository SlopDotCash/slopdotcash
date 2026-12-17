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
  const applicable: Readonly<Record<string, readonly string[]>> = {
    plan: ["--changed", "--base", "--story", "--all", "--no-cache", "--summary", "--branch"],
    run: ["--changed", "--base", "--story", "--all", "--no-cache", "--summary", "--branch"],
    record: ["--story", "--status", "--evidence", "--note", "--branch"],
    status: ["--summary", "--branch"],
    clean: [],
  };
  const subcommand = positionals[0];
  const allowed = subcommand === undefined ? undefined : applicable[subcommand];
  if (allowed !== undefined) {
    const present: readonly (readonly [string, boolean])[] = [
      ["--changed", flags.changed],
      ["--base", flags.base !== undefined],
      ["--story", flags.story !== undefined],
      ["--all", flags.all],
      ["--no-cache", flags["no-cache"]],
      ["--summary", flags.summary],
      ["--status", flags.status !== undefined],
      ["--evidence", flags.evidence !== undefined],
      ["--note", flags.note !== undefined],
      ["--branch", flags.branch !== undefined],
    ];
    for (const [name, isPresent] of present) {
      if (isPresent && !allowed.includes(name)) {
        return { ok: false, message: `${name} does not apply to qa ${subcommand ?? ""}.`, exitCode: 2 };
      }
    }
  }
  const resolvedPositionals =
    positionals[0] !== undefined && positionals[1] !== undefined
      ? [positionals[0], path.resolve(ctx.cwd, positionals[1])]
      : positionals;
  const { runQaCommand } = await import("vibestack/qa");
  const args = buildDelegatedArgs({
    positionals: resolvedPositionals,
    strings: [
      ["--base", flags.base],
      ["--story", flags.story],
      ["--status", flags.status],
      ["--evidence", flags.evidence],
      ["--note", flags.note],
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
