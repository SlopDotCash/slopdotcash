import { parseArgs, type ParseArgsOptionsConfig } from "node:util";

export type FlagKind = "boolean" | "string";

export interface FlagSpec {
  readonly kind: FlagKind;
  readonly short?: string;
  readonly multiple?: boolean;
  readonly description: string;
}

export type FlagSpecs = Readonly<Record<string, FlagSpec>>;

export type FlagValues<F extends FlagSpecs> = {
  readonly [K in keyof F]: F[K]["multiple"] extends true
    ? F[K]["kind"] extends "boolean"
      ? readonly boolean[]
      : readonly string[]
    : F[K]["kind"] extends "boolean"
      ? boolean
      : string | undefined;
};

export interface CliIo {
  readonly writeOut: (text: string) => void;
  readonly writeErr: (text: string) => void;
}

export interface CliContext {
  readonly rootDir: string;
  readonly cwd: string;
  readonly json: boolean;
  readonly io: CliIo;
}

export type CommandResult<T = unknown> =
  | { readonly ok: true; readonly data: T; readonly lines?: readonly string[] }
  | { readonly ok: false; readonly message: string; readonly exitCode?: number; readonly data?: T };

export interface CommandSpec<F extends FlagSpecs = FlagSpecs> {
  readonly name: string;
  readonly summary: string;
  readonly usage?: string;
  readonly flags?: F;
  readonly run: (
    args: { readonly flags: FlagValues<F>; readonly positionals: readonly string[] },
    ctx: CliContext,
  ) => CommandResult | Promise<CommandResult>;
}

export interface RegisteredCommand {
  readonly name: string;
  readonly summary: string;
  readonly usage?: string;
  readonly flags: FlagSpecs;
  readonly execute: (argv: readonly string[], ctx: CliContext) => Promise<CommandResult | "help">;
}

export interface RunCliOptions {
  readonly argv: readonly string[];
  readonly commands: readonly RegisteredCommand[];
  readonly rootDir: string;
  readonly cwd: string;
  readonly io: CliIo;
}

function buildParseConfig(flags: FlagSpecs): ParseArgsOptionsConfig {
  const config: ParseArgsOptionsConfig = {
    json: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  };
  for (const [name, spec] of Object.entries(flags)) {
    config[name] = {
      type: spec.kind,
      ...(spec.short !== undefined ? { short: spec.short } : {}),
      ...(spec.multiple === true ? { multiple: true } : {}),
    };
  }
  return config;
}

function extractFlags<F extends FlagSpecs>(
  specs: F,
  values: Record<string, string | boolean | (string | boolean)[] | undefined>,
): FlagValues<F> {
  const parsed: Record<string, boolean | string | readonly boolean[] | readonly string[] | undefined> = {};
  for (const [name, spec] of Object.entries(specs)) {
    const raw = values[name];
    if (spec.multiple === true) {
      if (spec.kind === "boolean") {
        parsed[name] = Array.isArray(raw) ? raw.filter((item): item is boolean => typeof item === "boolean") : [];
      } else {
        parsed[name] = Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : [];
      }
    } else if (spec.kind === "boolean") {
      parsed[name] = raw === true;
    } else {
      parsed[name] = typeof raw === "string" ? raw : undefined;
    }
  }
  return parsed as FlagValues<F>;
}

// Node's parseArgs keeps the "=" in a short string flag's attached value
// ("-p=apps/app" parses as "=apps/app"), while the long form strips it
// ("--package=apps/app" parses as "apps/app"). Rewrite the short attached
// form to the long form so both spellings name the same value; a value that
// itself starts with "=" keeps it ("-p==x" -> "--package==x").
function normalizeShortEquals(argv: readonly string[], flags: FlagSpecs): string[] {
  const byShort = new Map<string, string>();
  const stringTokens = new Set<string>();
  for (const [name, spec] of Object.entries(flags)) {
    if (spec.kind !== "string") continue;
    stringTokens.add(`--${name}`);
    if (spec.short) {
      byShort.set(spec.short, name);
      stringTokens.add(`-${spec.short}`);
    }
  }
  const out: string[] = [];
  let passthrough = false;
  let expectValue = false;
  for (const token of argv) {
    if (passthrough || expectValue) {
      expectValue = false;
      out.push(token);
      continue;
    }
    if (token === "--") {
      passthrough = true;
      out.push(token);
      continue;
    }
    if (stringTokens.has(token)) expectValue = true;
    const name = token.length > 2 && token[0] === "-" && token[2] === "=" ? byShort.get(token[1] ?? "") : undefined;
    out.push(name === undefined ? token : `--${name}=${token.slice(3)}`);
  }
  return out;
}

export function defineCommand<const F extends FlagSpecs = Record<never, never>>(
  spec: CommandSpec<F>,
): RegisteredCommand {
  const flags = (spec.flags ?? {}) as F;
  const parseConfig = buildParseConfig(flags);
  return {
    name: spec.name,
    summary: spec.summary,
    ...(spec.usage !== undefined ? { usage: spec.usage } : {}),
    flags,
    execute: async (argv, ctx) => {
      let parsed: ReturnType<typeof parseArgs>;
      try {
        parsed = parseArgs({
          args: normalizeShortEquals(argv, flags),
          options: parseConfig,
          allowPositionals: true,
          strict: true,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return { ok: false, message, exitCode: 2 };
      }
      if (parsed.values.help === true) return "help";
      try {
        return await spec.run(
          {
            flags: extractFlags(flags, parsed.values),
            positionals: parsed.positionals,
          },
          ctx,
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return { ok: false, message, exitCode: 1 };
      }
    },
  };
}

function describeFlag(name: string, spec: FlagSpec): string {
  const shortPrefix = spec.short ? `-${spec.short}, ` : "    ";
  const valueSuffix = spec.kind === "string" ? " <value>" : "";
  return `  ${shortPrefix}--${name}${valueSuffix}`;
}

function formatGlobalHelp(commands: readonly RegisteredCommand[]): string {
  const width = Math.max(4, ...commands.map((cmd) => cmd.name.length)) + 2;
  const lines = [
    "Usage: pnpm cli <command> [options]",
    "",
    "Commands:",
    `  ${"help".padEnd(width)}List commands or show help for one command`,
    ...commands.map((cmd) => `  ${cmd.name.padEnd(width)}${cmd.summary}`),
    "",
    "Global options:",
    "      --json             Emit structured JSON output",
    "  -h, --help             Show help",
    "",
  ];
  return lines.join("\n");
}

function formatCommandHelp(command: RegisteredCommand): string {
  const flagEntries = Object.entries(command.flags);
  const flagRows: readonly [string, string][] = [
    ...flagEntries.map(([name, spec]): [string, string] => [describeFlag(name, spec), spec.description]),
    ["      --json", "Emit structured JSON output"],
    ["  -h, --help", "Show help"],
  ];
  const width = Math.max(...flagRows.map(([label]) => label.length)) + 2;
  const lines = [
    `Usage: ${command.usage ?? `pnpm cli ${command.name} [options]`}`,
    "",
    command.summary,
    "",
    "Options:",
    ...flagRows.map(([label, desc]) => `${label.padEnd(width)}${desc}`),
    "",
  ];
  return lines.join("\n");
}

function commandManifest(command: RegisteredCommand) {
  return {
    name: command.name,
    summary: command.summary,
    usage: command.usage ?? `pnpm cli ${command.name} [options]`,
    flags: command.flags,
  };
}

function stringFlagTokens(command: RegisteredCommand | undefined): ReadonlySet<string> {
  const tokens = new Set<string>();
  if (command === undefined) return tokens;
  for (const [name, spec] of Object.entries(command.flags)) {
    if (spec.kind !== "string") continue;
    tokens.add(`--${name}`);
    if (spec.short) tokens.add(`-${spec.short}`);
  }
  return tokens;
}

function extractGlobalFlags(
  argv: readonly string[],
  byName: ReadonlyMap<string, RegisteredCommand>,
): { readonly json: boolean; readonly help: boolean; readonly rest: readonly string[] } {
  let json = false;
  let help = false;
  let passthrough = false;
  let expectFlagValue = false;
  let valueFlags: ReadonlySet<string> = new Set();
  let sawCommand = false;
  const rest: string[] = [];
  for (const token of argv) {
    if (passthrough) {
      rest.push(token);
      continue;
    }
    if (expectFlagValue) {
      expectFlagValue = false;
      rest.push(token);
      continue;
    }
    if (token === "--") {
      passthrough = true;
      rest.push(token);
      continue;
    }
    if (token === "--json") {
      json = true;
      continue;
    }
    if (token === "--help" || /^-h+$/.test(token)) {
      help = true;
      continue;
    }
    if (!sawCommand) {
      sawCommand = true;
      valueFlags = stringFlagTokens(byName.get(token));
    } else if (valueFlags.has(token)) {
      expectFlagValue = true;
    }
    rest.push(token);
  }
  return { json, help, rest };
}

function emitJson(io: CliIo, payload: unknown): void {
  io.writeOut(`${JSON.stringify(payload, null, 2)}\n`);
}

function emitFailure(io: CliIo, json: boolean, command: string | undefined, message: string, data?: unknown): void {
  if (json) {
    emitJson(io, {
      ok: false,
      ...(command !== undefined ? { command } : {}),
      error: message,
      ...(data !== undefined ? { data } : {}),
    });
    return;
  }
  io.writeErr(`error: ${message}\n`);
}

function emitCommandHelp(io: CliIo, json: boolean, command: RegisteredCommand): number {
  if (json) {
    emitJson(io, { ok: true, command: "help", data: commandManifest(command) });
  } else {
    io.writeOut(formatCommandHelp(command));
  }
  return 0;
}

export async function runCli(options: RunCliOptions): Promise<number> {
  const byName = new Map(options.commands.map((cmd) => [cmd.name, cmd]));
  const { json, help, rest } = extractGlobalFlags(options.argv, byName);
  const [first, ...tail] = rest;

  if (first === undefined || (first === "help" && (help || tail[0] === undefined))) {
    if (json) {
      emitJson(options.io, { ok: true, command: "help", data: { commands: options.commands.map(commandManifest) } });
    } else {
      options.io.writeOut(formatGlobalHelp(options.commands));
    }
    return 0;
  }

  if (first === "help") {
    const targetName = tail[0] ?? "";
    const target = byName.get(targetName);
    if (!target) {
      emitFailure(options.io, json, "help", `Unknown command "${targetName}". Run "pnpm cli --help" to list commands.`);
      return 2;
    }
    if (json) {
      emitJson(options.io, { ok: true, command: "help", data: commandManifest(target) });
    } else {
      options.io.writeOut(formatCommandHelp(target));
    }
    return 0;
  }

  const command = byName.get(first);
  if (!command) {
    emitFailure(options.io, json, undefined, `Unknown command "${first}". Run "pnpm cli --help" to list commands.`);
    return 2;
  }

  if (help) return emitCommandHelp(options.io, json, command);

  const ctx: CliContext = {
    rootDir: options.rootDir,
    cwd: options.cwd,
    json,
    io: options.io,
  };
  const result = await command.execute(tail, ctx);
  if (result === "help") return emitCommandHelp(options.io, json, command);
  if (!result.ok) {
    emitFailure(options.io, json, command.name, result.message, result.data);
    return result.exitCode ?? 1;
  }
  if (json) {
    emitJson(options.io, { ok: true, command: command.name, data: result.data });
  } else if (result.lines) {
    options.io.writeOut(`${result.lines.join("\n")}\n`);
  }
  return 0;
}
