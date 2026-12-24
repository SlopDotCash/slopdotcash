import { describe, expect, it } from "vitest";
import { clientKey, modelIdentityKey } from "../src/projections/modelIdentity.ts";

describe("a provider recorded with underscores", () => {
  it("still keys under its alias exactly as the hyphen spelling", () => {
    expect(modelIdentityKey("openai_codex", "gpt-5").provider).toBe("openai");
    expect(modelIdentityKey("Moonshot AI", "kimi-k2").provider).toBe("moonshotai");
    expect(modelIdentityKey("openai-codex", "gpt-5").key).toBe(modelIdentityKey("openai_codex", "gpt-5").key);
    expect(modelIdentityKey("openai", "openai_codex/gpt-5").model).toBe("gpt-5");
    expect(modelIdentityKey("anthropic", "claude-sonnet-4").key).toBe("anthropic/claude-sonnet-4");
  });
  it("still keys a client recorded with underscores as the hyphen spelling", () => {
    expect(clientKey("Claude_Code")).toBe("claude-code");
    expect(clientKey(" Muse ")).toBe("claude-code");
    expect(clientKey("  ")).toBeNull();
    expect(clientKey(undefined)).toBeNull();
  });
});
