import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";

const ctx = {
  json: true,
  rootDir: "/tmp",
  io: { writeOut: () => {}, writeErr: () => {} },
} as unknown as Parameters<typeof runDelegatedTool>[3];

function failing(stderr: string) {
  return runDelegatedTool("qa", ["check"], [], ctx, async (_argv, _rootDir, io) => {
    io.stdout(JSON.stringify({ error: "   " }));
    if (stderr) io.stderr(stderr);
    return 3;
  });
}

describe("runDelegatedTool blank error", () => {
  test("falls back to stderr, then to the exit code, when the JSON error is blank", async () => {
    await expect(failing("boom\n")).resolves.toMatchObject({ ok: false, message: "boom", exitCode: 3 });
    const bare = await failing("");
    expect(bare.ok).toBe(false);
    if (!bare.ok) expect(bare.message).toContain("exited with code 3");
  });
});
