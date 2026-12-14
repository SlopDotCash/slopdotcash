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

export function repeatedJsonKey(text: string): boolean {
  const stack: Array<Set<string> | null> = []
  let index = 0
  const readString = (): string | undefined => {
    let value = ""
    index += 1
    while (index < text.length) {
      const char = text[index] ?? ""
      if (char === '"') {
        index += 1
        return value
      }
      if (char === "\\") {
        const next = text[index + 1] ?? ""
        if (next === "u") {
          const code = Number.parseInt(text.slice(index + 2, index + 6), 16)
          if (!Number.isFinite(code)) return undefined
          value += String.fromCharCode(code)
          index += 6
        } else {
          value += next === "b" ? "\b" : next === "f" ? "\f" : next === "n" ? "\n" : next === "r" ? "\r" : next === "t" ? "\t" : next
          index += 2
        }
      } else {
        value += char
        index += 1
      }
    }
    return undefined
  }
  while (index < text.length) {
    const char = text[index] ?? ""
    if (char === "{") {
      stack.push(new Set<string>())
      index += 1
    } else if (char === "[") {
      stack.push(null)
      index += 1
    } else if (char === "}" || char === "]") {
      stack.pop()
      index += 1
    } else if (char === '"') {
      const value = readString()
      if (value === undefined) return false
      let next = index
      while (next < text.length && " \t\n\r".includes(text[next] ?? "")) next += 1
      const top = stack.at(-1)
      if (text[next] === ":" && top instanceof Set) {
        if (top.has(value)) return true
        top.add(value)
      }
    } else {
      index += 1
    }
  }
  return false
}

export function parseJsonOrUndefined(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed || repeatedJsonKey(trimmed)) return undefined;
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
    const parsedError =
      typeof parsed === "object" && parsed !== null && "error" in parsed && typeof parsed.error === "string"
        ? parsed.error
        : undefined;
    const message = parsedError ?? (errText || `${toolName} ${positionals[0] ?? ""} exited with code ${String(exitCode)}`.trim());
    return { ok: false, message, exitCode, ...(parsed !== undefined ? { data: parsed } : {}) };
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
