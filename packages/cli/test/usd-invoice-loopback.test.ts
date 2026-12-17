import os from "node:os";
import { afterEach, describe, expect, test, vi } from "vitest";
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

describe("usd-invoice loopback origin", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test.each(["http://[::ffff:7f0:1]", "http://[::ffff:7f:1]"])(
    "rejects the non-loopback IPv4-mapped http origin %s before transmitting the operator cookie",
    async (url) => {
      const fetchMock = vi.fn(() => Promise.resolve(new Response("{}", { status: 200 })));
      vi.stubGlobal("fetch", fetchMock);
      const rec = createRecorder();
      const scratch = os.tmpdir();
      expect(
        await runCli({
          argv: ["usd-invoice", "list", "--url", url, "--cookie", "slop_session=loopback-check", "--json"],
          commands,
          rootDir: scratch,
          cwd: scratch,
          io: rec.io,
        }),
      ).toBe(2);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(rec.out()).toContain("https://");
      expect(rec.out()).not.toContain("loopback-check");
    },
  );
});
