import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: () => undefined,
    },
    out: () => stdout.join(""),
  };
}

describe("help padded target", () => {
  test("shows the command a padded help target names", async () => {
    const padded = createRecorder();
    const paddedCode = await runCli({ argv: ["help", " status ", "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: padded.io });
    expect(paddedCode).toBe(0);
    const paddedPayload = JSON.parse(padded.out()) as { readonly ok: boolean; readonly data: { readonly name: string } };
    expect(paddedPayload.ok).toBe(true);
    expect(paddedPayload.data.name).toBe("status");

    const control = createRecorder();
    const controlCode = await runCli({ argv: ["help", "status", "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: control.io });
    expect(controlCode).toBe(0);
    const controlPayload = JSON.parse(control.out()) as { readonly ok: boolean; readonly data: { readonly name: string } };
    expect(controlPayload.ok).toBe(true);
    expect(controlPayload.data.name).toBe("status");
  });
});
