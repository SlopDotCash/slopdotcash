import { describe, expect, it, vi } from "vitest";
vi.mock("@repo/contributor/render/publication", () => ({ publishesGeneratedSkills: () => true }));
vi.mock("@repo/contributor/render/render", () => ({ renderProjectSkill: () => ({ kind: "rendered", files: [] }) }));
import { skillPreviews } from "../src/screens/setup/fields/skillFiles.ts";
describe("empty skill preview", () => {
  it("a skill preview with no files is refused", () => {
    expect(skillPreviews({}, {} as never)).toEqual({ kind: "refused" });
  });
});
