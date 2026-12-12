import path from "node:path";
import { commands, runCli } from "./index.ts";

// A reader that closes the pipe early (`pnpm cli status --json | head`) is
// not a failure: swallow EPIPE instead of crashing on it, and let the
// command finish with its real exit code, so a failed invocation whose
// stderr pipe is closed still reports failure instead of success.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
  });
}

const rootDir = path.resolve(import.meta.dirname, "../../..");

process.exitCode = await runCli({
  argv: process.argv.slice(2),
  commands,
  rootDir,
  cwd: process.cwd(),
  io: {
    writeOut: (text) => {
      process.stdout.write(text);
    },
    writeErr: (text) => {
      process.stderr.write(text);
    },
  },
});
