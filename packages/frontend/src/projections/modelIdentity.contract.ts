// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { vectors } from "../kernels/vectors.ts";
import { exactModelKey, modelIdentityKey } from "./modelIdentity.ts";

export const identitiesFoldOnlyKnownProviderAliases = vectors<readonly [string, string], ReturnType<typeof modelIdentityKey>>(
  [
    [["constructor", "gpt-5"], { provider: "constructor", model: "gpt-5", key: "constructor/gpt-5" }],
    [["__proto__", "glm-5"], { provider: "__proto__", model: "glm-5", key: "__proto__/glm-5" }],
    [[" OpenAI-Codex ", "gpt-5"], { provider: "openai", model: "gpt-5", key: "openai/gpt-5" }],
    [["openai", "openai/gpt-5"], { provider: "openai", model: "gpt-5", key: "openai/gpt-5" }],
    [["z-ai", "glm-5-4"], { provider: "zai", model: "glm-5.4", key: "zai/glm-5.4" }],
    [["alibaba", "qwen2-5-coder"], { provider: "alibaba", model: "qwen2.5-coder", key: "alibaba/qwen2.5-coder" }],
    [["meta", "llama3-1-8b"], { provider: "meta", model: "llama3.1-8b", key: "meta/llama3.1-8b" }],
    [["acme", "model-10-5"], { provider: "acme", model: "model-10.5", key: "acme/model-10.5" }],
    [["anthropic", "claude-sonnet-4-5-20250929"], { provider: "anthropic", model: "claude-sonnet-4.5-20250929", key: "anthropic/claude-sonnet-4.5-20250929" }],
  ],
  ([provider, model]) => modelIdentityKey(provider, model),
);

export const exactModelKeysRefuseBlankOrUnavailableModels = vectors<string, string | null>(
  [
    ["openai/gpt-5", "openai/gpt-5"],
    ["alibaba/qwen2-5-coder", "alibaba/qwen2.5-coder"],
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
