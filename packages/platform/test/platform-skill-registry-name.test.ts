import { describe, expect, it } from "vitest";
import { createSkillRegistryEmulator } from "../src/testing/emulate/skillRegistry.ts";
describe("skill registry publish", () => {
  it("a published skill name is a name the registry can read back", async () => {
    const emulator = await createSkillRegistryEmulator();
    try {
      const publish = (name: string) => fetch(`${emulator.origin}/api/v1/skills`, { method: "POST", headers: { authorization: "Bearer test", "content-type": "application/json" }, body: JSON.stringify({ name, description: "d", repository: "r", sourcePath: "SKILL.md", revision: "abc", revisionStatus: "verified", canonicalUrl: "https://example.com/skill", sha256: "00", digest: "sha256:00", content: "body" }) });
      expect((await publish("__proto__")).status).toBe(400);
      expect((await publish("My Skill")).status).toBe(400);
      expect((await publish("my-skill")).status).toBe(201);
      expect((await fetch(`${emulator.origin}/api/v1/skills/my-skill`)).status).toBe(200);
    } finally {
      await emulator.stop();
    }
  });
});
