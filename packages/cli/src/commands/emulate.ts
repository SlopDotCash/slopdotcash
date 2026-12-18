import path from "node:path";
import { pathToFileURL } from "node:url";
import type { CliContext, CommandResult } from "../runner.ts";
import { buildDelegatedArgs, runDelegatedTool } from "./delegate.ts";

interface EmulateFlags {
  readonly run: string | undefined;
  readonly browse: boolean;
  readonly tasks: boolean;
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

interface WebsiteClient {
  websiteCommand(options: { sites: readonly string[]; run: string | undefined; browse: boolean; tasks: boolean }): Promise<CommandResult>;
}

function isWebsiteClient(value: unknown): value is WebsiteClient {
  return typeof value === "object" && value !== null && "websiteCommand" in value && typeof value.websiteCommand === "function";
}

// spec/governance.md, "Story: Complete the approved MVP with auditable evidence"
async function runWebsites(sites: readonly string[], flags: EmulateFlags): Promise<CommandResult> {
  for (const [name, value] of Object.entries(flags)) {
    if (name === "run" || name === "browse" || name === "tasks" || value === undefined || value === false || (Array.isArray(value) && value.length === 0)) continue;
    return { ok: false, message: `--${name} is unavailable for website twins. Use VIBESTACK_TWINS_URL for the loopback server.`, exitCode: 2 };
  }
  const root = process.env.VIBESTACK_EMULATORS_DIR;
  if (!root || !path.isAbsolute(root)) {
    return { ok: false, message: "Set VIBESTACK_EMULATORS_DIR to the absolute path of a trusted vibestack-emulators checkout.", exitCode: 2 };
  }
  const client: unknown = await import(pathToFileURL(path.join(root, "qa/consumer.mjs")).href);
  if (!isWebsiteClient(client)) return { ok: false, message: "Update the vibestack-emulators checkout to use website checks.", exitCode: 2 };
  if (flags.tasks && (!("practiceTasks" in client) || typeof client.practiceTasks !== "function")) {
    return { ok: false, message: "Update the vibestack-emulators checkout to use --tasks.", exitCode: 2 };
  }
  return client.websiteCommand({ sites, run: flags.run, browse: flags.browse, tasks: flags.tasks });
}

export async function runEmulate(
  { flags, positionals }: { readonly flags: EmulateFlags; readonly positionals: readonly string[] },
  ctx: CliContext,
): Promise<CommandResult> {
  const subcommand = positionals[0];
  if (subcommand === "twins") return runWebsites(positionals.slice(1), flags);
  if (flags.tasks) return { ok: false, message: "--tasks requires emulate twins.", exitCode: 2 };
  if (flags.browse || flags.run !== undefined) return { ok: false, message: "--run and --browse require emulate twins.", exitCode: 2 };
  const { findUnexpectedEmulatePositional, runEmulateCommand } = await import("vibestack/emulate");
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
