import { describe, expect, it } from "vitest";
import { modelIdentityKey } from "../src/projections/modelIdentity.ts";

describe("a model provider recorded with underscores", () => {
  it("still folds to its canonical identity", () => {
    expect(modelIdentityKey("openai_codex", "gpt-5")).toEqual({ provider: "openai", model: "gpt-5", key: "openai/gpt-5" });
    expect(modelIdentityKey("openai-codex", "gpt-5")).toEqual(modelIdentityKey("openai_codex", "gpt-5"));
    expect(modelIdentityKey("z_ai", "glm-4-6")).toEqual({ provider: "zai", model: "glm-4.6", key: "zai/glm-4.6" });
    expect(modelIdentityKey("moonshot_ai", "moonshot_ai/kimi-k2")).toEqual({
      provider: "moonshotai",
      model: "kimi-k2",
      key: "moonshotai/kimi-k2",
    });
  });
  it("still leaves an ordinary provider alone", () => {
    expect(modelIdentityKey("acme", "model-1")).toEqual({ provider: "acme", model: "model-1", key: "acme/model-1" });
  });
});
