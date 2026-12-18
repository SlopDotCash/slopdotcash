import type { CliContext, CommandResult } from "../runner.ts";

export interface DelegatedIo {
  readonly stdout: (chunk: string) => void;
  readonly stderr: (chunk: string) => void;
}

export interface DelegatedArgsSpec {
  readonly positionals: readonly string[];
  readonly strings?: readonly (readonly [string, string | undefined])[];
  readonly multiStrings?: readonly (readonly [string, readonly string[]])[];
  readonly booleans?: readonly (readonly [string, boolean])[];
  readonly json: boolean;
}

export function buildDelegatedArgs(spec: DelegatedArgsSpec): string[] {
  const [subcommand, ...rest] = spec.positionals;
  const args: string[] = subcommand === undefined ? [] : [subcommand];
  for (const [flag, value] of spec.strings ?? []) {
    if (value !== undefined) args.push(`${flag}=${value}`);
  }
  for (const [flag, values] of spec.multiStrings ?? []) {
    for (const value of values) args.push(`${flag}=${value}`);
  }
  for (const [flag, enabled] of spec.booleans ?? []) {
    if (enabled) args.push(flag);
  }
  if (spec.json) args.push("--json");
  if (rest.length > 0) args.push("--", ...rest);
  return args;
}

function parseJsonOrUndefined(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

export async function runDelegatedTool(
  toolName: string,
  positionals: readonly string[],
  args: readonly string[],
  ctx: CliContext,
  invoke: (argv: readonly string[], rootDir: string, io: DelegatedIo) => Promise<number>,
): Promise<CommandResult> {
  const outChunks: string[] = [];
  const errChunks: string[] = [];
  const exitCode = await invoke(args, ctx.rootDir, {
    stdout: (chunk) => {
      outChunks.push(chunk);
    },
    stderr: (chunk) => {
      errChunks.push(chunk);
    },
  });
  const outText = outChunks.join("");
  const rawErr = errChunks.join("");
  const errText = rawErr.trim();
  const parsed = ctx.json ? parseJsonOrUndefined(outText) : undefined;
  const trimmedOut = outText.replace(/\n$/, "");
  if (exitCode !== 0) {
    if (!ctx.json && trimmedOut.length > 0) ctx.io.writeOut(`${trimmedOut}\n`);
    const parsedErr = ctx.json ? parseJsonOrUndefined(errText) : undefined;
    const errorField = (value: unknown): string | undefined =>
      typeof value === "object" && value !== null && "error" in value && typeof value.error === "string"
        ? value.error
        : undefined;
    const parsedError = errorField(parsed) ?? errorField(parsedErr);
    const message = parsedError ?? (errText || `${toolName} ${positionals[0] ?? ""} exited with code ${String(exitCode)}`.trim());
    const data = parsed ?? parsedErr;
    return { ok: false, message, exitCode, ...(data !== undefined ? { data } : {}) };
  }
  if (errText.length > 0) {
    ctx.io.writeErr(rawErr.endsWith("\n") ? rawErr : `${rawErr}\n`);
  }
  return {
    ok: true,
    data: parsed ?? { exitCode, output: trimmedOut },
    ...(outText.length > 0 ? { lines: trimmedOut.split("\n") } : {}),
  };
}
