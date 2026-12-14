import { describe, expect, it } from "vitest";
import { startStandaloneEmulator } from "../src/testing/emulate/serve.ts";

describe("standalone emulator raw GitHub paths", () => {
  it("keeps a double slash after __raw on the raw authority", async () => {
    const service = await startStandaloneEmulator({ service: "github" });
    try {
      await fetch(`${service.origin}/__raw//owner/repo/main/file.txt`);
      await fetch(`${service.origin}/__raw/owner/repo/main/file.txt?plain=1`);
      const calls = await fetch(`${service.origin}/__control/calls`, { method: "POST" });
      const body = await calls.json() as { githubRequests: Array<{ url: string }> };
      expect(body.githubRequests.map((request) => request.url)).toEqual([
        "https://raw.githubusercontent.com//owner/repo/main/file.txt",
        "https://raw.githubusercontent.com/owner/repo/main/file.txt?plain=1",
      ]);
    } finally {
      await service.stop();
    }
  });
});
