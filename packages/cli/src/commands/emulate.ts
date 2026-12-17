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

export async function runEmulate(
  { flags, positionals }: { readonly flags: EmulateFlags; readonly positionals: readonly string[] },
  ctx: CliContext,
): Promise<CommandResult> {
  const { findUnexpectedEmulatePositional, runEmulateCommand } = await import("vibestack/emulate");
  const subcommand = positionals[0];
  if (subcommand !== undefined) {
    const unexpected = findUnexpectedEmulatePositional(subcommand, positionals.slice(1), flags.service);
    if (unexpected !== undefined) {
      return { ok: false, message: `Unexpected positional argument "${unexpected}".`, exitCode: 2 };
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
  for (const [name, values] of [
    ["--header", flags.header],
    ["--ignore-key", flags["ignore-key"]],
  ] as const) {
    if (values.some((value) => value.trim() === "")) {
      return { ok: false, message: `${name} must not be empty.`, exitCode: 2 };
    }
  }
  const applicable: Readonly<Record<string, readonly string[]>> = {
    audit: ["--manifest"],
    status: ["--manifest", "--strict-verified"],
    capture: ["--service", "--url", "--method", "--header", "--body", "--out"],
    verify: [
      "--manifest",
      "--service",
      "--method",
      "--header",
      "--body",
      "--capture",
      "--emulator-url",
      "--path",
      "--allow-extra-keys",
      "--ignore-key",
    ],
    start: ["--manifest", "--service", "--timeout"],
    stop: ["--service", "--timeout"],
    ps: ["--service"],
  };
  const allowed = subcommand === undefined ? undefined : applicable[subcommand];
  if (allowed !== undefined) {
    const present: readonly (readonly [string, boolean])[] = [
      ["--manifest", flags.manifest !== undefined],
      ["--strict-verified", flags["strict-verified"]],
      ["--service", flags.service !== undefined],
      ["--url", flags.url !== undefined],
      ["--method", flags.method !== undefined],
      ["--header", flags.header.length > 0],
      ["--body", flags.body !== undefined],
      ["--out", flags.out !== undefined],
      ["--capture", flags.capture !== undefined],
      ["--emulator-url", flags["emulator-url"] !== undefined],
      ["--path", flags.path !== undefined],
      ["--allow-extra-keys", flags["allow-extra-keys"]],
      ["--ignore-key", flags["ignore-key"].length > 0],
      ["--timeout", flags.timeout !== undefined],
    ];
    for (const [name, isPresent] of present) {
      if (isPresent && !allowed.includes(name)) {
        return { ok: false, message: `${name} does not apply to emulate ${subcommand ?? ""}.`, exitCode: 2 };
      }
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
