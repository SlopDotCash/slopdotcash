import type { CliContext, CommandResult } from "../runner.ts";
import { buildDelegatedArgs, runDelegatedTool } from "./delegate.ts";

interface EmulateFlags {
  readonly manifest: string | undefined;
  readonly "strict-verified": boolean;
  readonly service: string | undefined;
  readonly url: string | undefined;
  readonly method: string | undefined;
  readonly header: readonly string[];
  readonly body: string | undefined;
  readonly out: string | undefined;
  readonly capture: string | undefined;
  readonly "emulator-url": string | undefined;
  readonly path: string | undefined;
  readonly "allow-extra-keys": boolean;
  readonly "ignore-key": readonly string[];
  readonly timeout: string | undefined;
}

function parsePositiveTimeout(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!/^\d+$/u.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? String(parsed) : undefined;
}

const SERVICE_POSITIONAL_SUBCOMMANDS: ReadonlySet<string> = new Set(["start", "stop", "ps"]);
const KNOWN_SUBCOMMANDS: ReadonlySet<string> = new Set([
  "audit",
  "status",
  "capture",
  "verify",
  "start",
  "stop",
  "ps",
]);

export async function runEmulate(
  { flags, positionals }: { readonly flags: EmulateFlags; readonly positionals: readonly string[] },
  ctx: CliContext,
): Promise<CommandResult> {
  const subcommand = positionals[0];
  if (subcommand !== undefined && KNOWN_SUBCOMMANDS.has(subcommand)) {
    if (SERVICE_POSITIONAL_SUBCOMMANDS.has(subcommand)) {
      if (positionals.length > 2) {
        return { ok: false, message: `Unexpected positional argument "${positionals[2] ?? ""}".`, exitCode: 2 };
      }
      if (positionals.length === 2 && flags.service !== undefined) {
        return { ok: false, message: `Unexpected positional argument "${positionals[1] ?? ""}".`, exitCode: 2 };
      }
    } else if (positionals.length > 1) {
      return { ok: false, message: `Unexpected positional argument "${positionals[1] ?? ""}".`, exitCode: 2 };
    }
  }
  for (const [name, value] of [
    ["--manifest", flags.manifest],
    ["--service", flags.service],
    ["--url", flags.url],
    ["--method", flags.method],
    ["--body", flags.body],
    ["--out", flags.out],
    ["--capture", flags.capture],
    ["--emulator-url", flags["emulator-url"]],
    ["--path", flags.path],
    ["--timeout", flags.timeout],
  ] as const) {
    if (value !== undefined && value.trim() === "") {
      return { ok: false, message: `${name} must not be empty.`, exitCode: 2 };
    }
  }
  let normalizedTimeout: string | undefined;
  if (flags.timeout !== undefined) {
    normalizedTimeout = parsePositiveTimeout(flags.timeout);
    if (normalizedTimeout === undefined) {
      return {
        ok: false,
        message: `--timeout must be a positive integer (got ${flags.timeout})`,
        exitCode: 2,
      };
    }
  }
  const { runEmulateCommand } = await import("vibestack/emulate");
  const args = buildDelegatedArgs({
    positionals,
    strings: [
      ["--manifest", flags.manifest],
      ["--service", flags.service],
      ["--url", flags.url],
      ["--method", flags.method],
      ["--body", flags.body],
      ["--out", flags.out],
      ["--capture", flags.capture],
      ["--emulator-url", flags["emulator-url"]],
      ["--path", flags.path],
      ["--timeout", normalizedTimeout],
    ],
    multiStrings: [
      ["--header", flags.header],
      ["--ignore-key", flags["ignore-key"]],
    ],
    booleans: [
      ["--strict-verified", flags["strict-verified"]],
      ["--allow-extra-keys", flags["allow-extra-keys"]],
    ],
    json: ctx.json,
  });
  return runDelegatedTool("emulate", positionals, args, ctx, runEmulateCommand);
}
