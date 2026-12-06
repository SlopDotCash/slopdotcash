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
  const { runQaCommand } = await import("vibestack/qa");
  const args = buildDelegatedArgs({
    positionals,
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
  return runDelegatedTool("qa", positionals, args, ctx, runQaCommand);
}
