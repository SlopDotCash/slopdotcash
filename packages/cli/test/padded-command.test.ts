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

describe("padded command names", () => {
  test("runs the command a padded command name names", async () => {
    const padded = createRecorder();
    expect(
      await runCli({ argv: [" status ", "--help", "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: padded.io }),
    ).toBe(0);
    const paddedPayload = JSON.parse(padded.out()) as { ok: boolean; command: string; data: { name: string } };
    expect(paddedPayload.ok).toBe(true);
    expect(paddedPayload.command).toBe("help");
    expect(paddedPayload.data.name).toBe("status");

    const helpTarget = createRecorder();
    expect(
      await runCli({ argv: ["help", " status ", "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: helpTarget.io }),
    ).toBe(0);
    const helpTargetPayload = JSON.parse(helpTarget.out()) as { ok: boolean; command: string; data: { name: string } };
    expect(helpTargetPayload.ok).toBe(true);
    expect(helpTargetPayload.command).toBe("help");
    expect(helpTargetPayload.data.name).toBe("status");

    const paddedHelp = createRecorder();
    expect(
      await runCli({ argv: [" help ", "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: paddedHelp.io }),
    ).toBe(0);
    const paddedHelpPayload = JSON.parse(paddedHelp.out()) as { ok: boolean; command: string };
    expect(paddedHelpPayload.ok).toBe(true);
    expect(paddedHelpPayload.command).toBe("help");

    const blank = createRecorder();
    expect(
      await runCli({ argv: ["   ", "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: blank.io }),
    ).toBe(2);

    const unknown = createRecorder();
    expect(
      await runCli({ argv: [" nope ", "--json"], commands, rootDir: process.cwd(), cwd: process.cwd(), io: unknown.io }),
    ).toBe(2);
    const unknownPayload = JSON.parse(unknown.out()) as { ok: boolean; error: string };
    expect(unknownPayload.ok).toBe(false);
    expect(unknownPayload.error).toBe('Unknown command "nope". Run "pnpm cli --help" to list commands.');
  });
});
