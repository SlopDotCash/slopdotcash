import { describe, expect, test } from "vitest";
import { defineCommand, type CliContext } from "../src/runner.ts";

const ctx: CliContext = {
  rootDir: "/tmp",
  cwd: "/tmp",
  json: false,
  io: { writeOut: () => undefined, writeErr: () => undefined },
};

const command = defineCommand({
  name: "probe",
  summary: "probe",
  flags: {
    port: { kind: "string", short: "p", description: "port" },
    tag: { kind: "string", multiple: true, description: "tag" },
    force: { kind: "boolean", description: "force" },
  },
  run: ({ flags }) => ({ ok: true, data: flags }),
});

describe("defineCommand flag parsing", () => {
  test("a value flag passed twice is refused instead of silently overwritten", async () => {
    const repeated = await command.execute(["--port", "5173", "--port", "9999"], ctx);
    expect(repeated).toEqual({ ok: false, message: "Flag --port was passed more than once.", exitCode: 2 });
    const mixed = await command.execute(["-p", "5173", "--port=9999"], ctx);
    expect(mixed).toEqual({ ok: false, message: "Flag --port was passed more than once.", exitCode: 2 });
  });

  test("multiple, boolean, and positional spellings still parse", async () => {
    const multiple = await command.execute(["--tag", "a", "--tag", "b", "--force", "--force"], ctx);
    expect(multiple).toEqual({ ok: true, data: { tag: ["a", "b"], force: true } });
    const positional = await command.execute(["--port", "5173", "--", "--port", "9999"], ctx);
    expect(positional).toEqual({ ok: true, data: { port: "5173", tag: [], force: false } });
  });
});
