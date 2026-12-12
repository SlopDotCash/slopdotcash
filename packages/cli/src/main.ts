import path from "node:path";
import { commands, runCli } from "./index.ts";

// A reader that closes the pipe early (`pnpm cli status --json | head`) is
// not a failure: end quietly instead of crashing on an unhandled EPIPE, as
// the remote box entry already does for its stdout.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") process.exit(0);
    throw error;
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
