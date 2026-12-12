import { describe, expect, test } from "vitest";
import { defineCommand } from "../src/runner.ts";

describe("defineCommand reserved global flags", () => {
  test("refuses a command flag named json or help, or shortened to -h", () => {
    const run = () => ({ ok: true as const, data: null });
    expect(() =>
      defineCommand({ name: "demo", summary: "Demo", flags: { json: { kind: "string", description: "Value" } }, run }),
    ).toThrow(/--json, --help and -h are global flags/u);
    expect(() =>
      defineCommand({ name: "demo", summary: "Demo", flags: { help: { kind: "string", description: "Value" } }, run }),
    ).toThrow(/--json, --help and -h are global flags/u);
    expect(() =>
      defineCommand({
        name: "demo",
        summary: "Demo",
        flags: { host: { kind: "string", short: "h", description: "Host" } },
        run,
      }),
    ).toThrow(/--json, --help and -h are global flags/u);
  });

  test("still defines a command with ordinary flags", () => {
    const command = defineCommand({
      name: "demo",
      summary: "Demo",
      flags: { host: { kind: "string", short: "H", description: "Host" } },
      run: () => ({ ok: true as const, data: null }),
    });
    expect(command.name).toBe("demo");
  });
});
