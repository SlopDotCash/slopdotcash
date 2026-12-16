// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { vectors } from "../kernels/vectors.ts";
import { clientKey, exactModelKey, modelIdentityKey } from "./modelIdentity.ts";

export const identitiesFoldOnlyKnownProviderAliases = vectors<readonly [string, string], ReturnType<typeof modelIdentityKey>>(
  [
    [["constructor", "gpt-5"], { provider: "constructor", model: "gpt-5", key: "constructor/gpt-5" }],
    [["__proto__", "glm-5"], { provider: "__proto__", model: "glm-5", key: "__proto__/glm-5" }],
    [[" OpenAI-Codex ", "gpt-5"], { provider: "openai", model: "gpt-5", key: "openai/gpt-5" }],
    [["openai", "openai/gpt-5"], { provider: "openai", model: "gpt-5", key: "openai/gpt-5" }],
    [["z-ai", "glm-5-4"], { provider: "zai", model: "glm-5.4", key: "zai/glm-5.4" }],
  ],
  ([provider, model]) => modelIdentityKey(provider, model),
);

export const exactModelKeysRefuseBlankOrUnavailableModels = vectors<string, string | null>(
  [
    ["openai/gpt-5", "openai/gpt-5"],
    [" OpenAI-Codex / gpt-5 ", "openai/gpt-5"],
    ["openai/unavailable", null],
    ["openai/ unavailable ", null],
    ["openai/UNAVAILABLE ", null],
    ["openai/", null],
    ["openai/   ", null],
    ["   /gpt-5", null],
    ["openai/openai/", null],
    ["openai/openai-codex/UNAVAILABLE", null],
    ["OpenAI-Codex/OpenAI/unavailable", null],
    ["openai/openai-codex/gpt-5", "openai/gpt-5"],
    ["/gpt-5", null],
    ["gpt-5", null],
  ],
  (identifier) => exactModelKey(identifier),
);

// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
export const clientNamesFoldTheirSpacing = vectors<string | null | undefined, string | null>(
  [
    ["Claude Code", "claude code"],
    [" claude  code ", "claude code"],
    ["claude\tcode", "claude code"],
    ["claude\ncode", "claude code"],
    ["", null],
    ["   ", null],
    [null, null],
    [undefined, null],
  ],
  clientKey,
);
