// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { clientKey, exactModelKey, modelIdentityKey } from "../src/projections/modelIdentity.ts";

describe("model identity recording spelling", () => {
  it("keys an underscore-recorded identity the same as an ordinary one", () => {
    expect(modelIdentityKey(" OpenAI_Codex ", "openai_codex/gpt-5")).toEqual(modelIdentityKey("openai", "gpt-5"));
    expect(modelIdentityKey("z ai", "glm-4").provider).toBe("zai");
    expect(modelIdentityKey("Moonshot_AI", "kimi-k2").provider).toBe("moonshotai");
    expect(exactModelKey("openai_codex/gpt-5")).toBe("openai/gpt-5");
    expect(clientKey(" Muse_Code ")).toBe("muse-code");
  });

  it("still keys an ordinary identity as before", () => {
    expect(modelIdentityKey("openai", "gpt-5")).toEqual({ provider: "openai", model: "gpt-5", key: "openai/gpt-5" });
    expect(clientKey("muse-code")).toBe("muse-code");
    expect(clientKey("  ")).toBeNull();
    expect(exactModelKey("openai/")).toBeNull();
  });
});
