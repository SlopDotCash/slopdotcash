import { describe, expect, it, vi } from "vitest";
const captured: string[][] = [];
vi.mock("vibestack/emulate", () => ({ findUnexpectedEmulatePositional: () => undefined, runEmulateCommand: async (args: string[]) => { captured.push(args); return 0; } }));
import { runEmulate } from "../src/commands/emulate.ts";
describe("emulate flag whitespace", () => {
  it("an emulate flag value spelled with surrounding space reads trimmed", async () => {
    const flags = { manifest: undefined, "strict-verified": false, service: " foo ", url: undefined, method: undefined, header: [" X: y "], body: undefined, out: undefined, capture: undefined, "emulator-url": undefined, path: undefined, "allow-extra-keys": false, "ignore-key": [], timeout: undefined };
    const ctx = { json: false, rootDir: ".", io: { writeOut: () => undefined, writeErr: () => undefined } };
    await runEmulate({ flags, positionals: ["run"] }, ctx as never);
    expect(captured[0]).toContain("--service=foo");
    expect(captured[0]).toContain("--header=X: y");
  });
});
