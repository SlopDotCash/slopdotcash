import { describe, expect, it } from "vitest";
import { modelIdentityKey } from "../src/projections/modelIdentity.ts";

describe("a model provider recorded with underscores", () => {
  it("still folds to its canonical identity", () => {
    expect(modelIdentityKey("openai_codex", "gpt-5")).toEqual(modelIdentityKey("openai-codex", "gpt-5"));
    expect(modelIdentityKey("z_ai", "glm-4")).toEqual(modelIdentityKey("z-ai", "glm-4"));
    expect(modelIdentityKey("moonshot_ai", "kimi-k2")).toEqual(modelIdentityKey("moonshot-ai", "kimi-k2"));
    expect(modelIdentityKey("x_ai", "grok-4")).toEqual(modelIdentityKey("x-ai", "grok-4"));
    expect(modelIdentityKey("openai", "openai_codex/gpt-5")).toEqual(modelIdentityKey("openai", "gpt-5"));
    expect(modelIdentityKey("openai", "gpt-5").key).toBe("openai/gpt-5");
  });
});
