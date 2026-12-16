import { describe, expect, it } from "vitest";
import { createTangledEmulator, tangledDefaults } from "../src/testing/emulate/tangled.ts";
describe("tangled pull list", () => {
  it("a tangled list cursor is a whole non-negative offset", async () => {
    const emulator = await createTangledEmulator();
    try {
      const ask = (cursor: string) => fetch(`${emulator.origin}/xrpc/org.tangled.repo.listPulls?subject=${encodeURIComponent(tangledDefaults.repoDid)}&status=completed&cursor=${cursor}`);
      expect((await ask("-1")).status).toBe(400);
      expect((await ask("abc")).status).toBe(400);
      expect((await ask("1.5")).status).toBe(400);
      const first = await ask("0");
      expect(first.status).toBe(200);
      expect(((await first.json()) as { items: unknown[] }).items).toHaveLength(1);
    } finally {
      await emulator.stop();
    }
  });
});
