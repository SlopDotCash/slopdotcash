// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { exactModelKey, modelIdentityKey } from "../src/projections/modelIdentity.ts";

describe("model identity provider prefixes", () => {
  it("folds a repeated provider prefix to the same key as one", () => {
    expect(modelIdentityKey("openai", "openai/openai/gpt-5").key).toBe("openai/gpt-5");
    expect(modelIdentityKey("openai", "openai/openai-codex/openai/gpt-5").key).toBe("openai/gpt-5");
    expect(exactModelKey("openai/openai/openai/gpt-5")).toBe("openai/gpt-5");
  });

  it("still refuses an unavailable model behind repeated prefixes", () => {
    expect(exactModelKey("openai/openai/openai/unavailable")).toBeNull();
  });

  it("keeps a different provider prefix in the model name", () => {
    expect(modelIdentityKey("openai", "anthropic/claude-sonnet-4-5").key).toBe("openai/anthropic/claude-sonnet-4.5");
  });
});
