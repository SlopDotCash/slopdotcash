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
    [["deepseek", "deepseek-v3-1"], { provider: "deepseek", model: "deepseek-v3.1", key: "deepseek/deepseek-v3.1" }],
    [["moonshotai", "kimi-k2-5"], { provider: "moonshotai", model: "kimi-k2.5", key: "moonshotai/kimi-k2.5" }],
    [["qwen", "qwen2-5-72b"], { provider: "qwen", model: "qwen2.5-72b", key: "qwen/qwen2.5-72b" }],
    [["qwen", "qwen3-235b-a22b"], { provider: "qwen", model: "qwen3-235b-a22b", key: "qwen/qwen3-235b-a22b" }],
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
