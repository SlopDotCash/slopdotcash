// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { exactModelKey } from "../src/projections/modelIdentity.ts";

describe("exact model key", () => {
  it("keeps an exact provider and model, folding known aliases", () => {
    expect(exactModelKey("openai/gpt-5")).toBe("openai/gpt-5");
    expect(exactModelKey(" OpenAI-Codex / gpt-5 ")).toBe("openai/gpt-5");
    expect(exactModelKey("z.ai/glm-5-4")).toBe("zai/glm-5.4");
  });

  it("refuses a placeholder or unavailable provider or model", () => {
    expect(exactModelKey("unknown/gpt-5")).toBeNull();
    expect(exactModelKey("unavailable/gpt-5")).toBeNull();
    expect(exactModelKey("openai/unknown")).toBeNull();
    expect(exactModelKey("openai/unavailable")).toBeNull();
    expect(exactModelKey("provider/model")).toBeNull();
  });
});
