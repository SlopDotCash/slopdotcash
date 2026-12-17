#!/usr/bin/env node
// `node <tool>/stories/cli.ts gen [--watch] [--check]`, run from the project whose components it reads.
import { watch } from "node:fs";
import { enableCompileCache } from "node:module";
import { parseArgs } from "node:util";

const USAGE = "usage: stories gen [--watch] [--check]";

class CliUsageError extends Error {}

type ParsedCommand = {
  watch: boolean;
  check: boolean;
};

function parseCommand(argv: string[]): ParsedCommand {
  const [command, ...rest] = argv;
  if (command !== "gen") {
    throw new CliUsageError(USAGE);
  }
  let values: { watch?: boolean; check?: boolean };
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: rest,
      options: {
        watch: { type: "boolean" },
        check: { type: "boolean" },
      },
      strict: true,
      allowPositionals: true,
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliUsageError(`${message}\n${USAGE}`);
  }
  if (positionals.length > 0) {
    throw new CliUsageError(`unexpected argument: ${positionals[0]}\n${USAGE}`);
  }
  if (values.watch === true && values.check === true) {
    throw new CliUsageError(`--watch and --check cannot be used together\n${USAGE}`);
  }
  return { watch: values.watch === true, check: values.check === true };
}

try {
  const parsed = parseCommand(process.argv.slice(2));
  // Before the TypeScript compiler loads: most of a run that finds nothing changed is compiling it.
  enableCompileCache();
  const { generator, listener } = await import("./emit.ts");
  const root = process.cwd();
  const run = generator({ root });
  /** Brings the output up to date and says what changed, if anything did; false when a component could not be given stories. */
  function once(observe?: (file: string) => void): boolean {
    const start = performance.now();
    const { index, written, removed, analyzed, diagnostics } = run(observe);
    const stories = index.components.reduce((sum, c) => sum + c.stories.length, 0);
    if (analyzed || written.length || removed.length)
      console.log(`${index.components.length} components, ${stories} stories: ${analyzed} files analyzed, ${written.length} written, ${removed.length} removed in ${Math.round(performance.now() - start)} ms`);
    for (const line of diagnostics) console.error(`✗ ${line}`);
    return diagnostics.length === 0;
  }
  if (parsed.watch) {
    const changed = listener(root, undefined, once);
    const local = watch(root, { recursive: true }, (_, file) => changed.change(file ?? undefined));
    local.once("close", changed.close);
  } else if (!once() && parsed.check) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = error instanceof CliUsageError ? 2 : 1;
}
