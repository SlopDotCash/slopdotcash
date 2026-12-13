// spec/contributor/workflow.md, "Submission requires exact attribution and a fresh pre-submission read"
import { Schema } from "effect";

export const UNAVAILABLE_MODEL_IDENTIFIER = "unavailable";

const COMMON_PLACEHOLDERS: ReadonlyArray<string> = ["na", "none", "notapplicable", "notavailable", "notprovided", "notspecified", "null", "other", "placeholder", "tbd", "tobedetermined", "todo", "unknown", "unspecified"];

const normalized = (value: string) => value.toLowerCase().replaceAll(/[^a-z0-9]/g, "");

const GENERIC_WORDS: ReadonlyArray<string> = ["agent", "ai", "app", "cli", "client", "llm", "model", "provider", "version"];

const MODEL_FAMILIES: ReadonlyArray<string> = ["claude", "gemini", "gpt", "grok", "llama"];

const isPlaceholder = (value: string, placeholders: ReadonlyArray<string>) => {
  let name = normalized(value);
  const words = [...new Set([...COMMON_PLACEHOLDERS, ...placeholders, ...GENERIC_WORDS])].sort((a, b) => b.length - a.length);
  let stripped = false;
  let vague = false;
  while (name.length > 0) {
    const word = words.find((candidate) => name.startsWith(candidate) || name.endsWith(candidate));
    if (word === undefined) break;
    name = name.startsWith(word) ? name.slice(word.length) : name.slice(0, -word.length);
    stripped = true;
    if (!MODEL_FAMILIES.includes(word)) vague = true;
  }
  return name === "" ? stripped : stripped && vague && /^v?\d+$/.test(name);
};

const exactIdentity = (maximumLength: number, placeholders: ReadonlyArray<string>) =>
  Schema.String.check(
    Schema.isBetweenLength(1, maximumLength),
    Schema.isPattern(/^[@~]?[A-Za-z0-9](?:[A-Za-z0-9._:@/+~-]{0,126}[A-Za-z0-9])?$/),
    Schema.makeFilter(
      (value: string) => !isPlaceholder(value, placeholders),
      { expected: "an exact identifier, not a placeholder" },
    ),
  );

export const ProviderIdentifier = exactIdentity(64, ["ai", "model", "provider"]);

export const ModelIdentifier = exactIdentity(128, ["ai", "claude", "gemini", "gpt", "grok", "llama", "llm", "model", UNAVAILABLE_MODEL_IDENTIFIER]);

export const ClientIdentifier = exactIdentity(64, ["agent", "app", "cli", "client"]);

export const ClientVersion = exactIdentity(128, ["current", "latest", "version"]);

export const isExactProviderIdentifier = Schema.is(ProviderIdentifier);

export const isExactModelIdentifier = Schema.is(ModelIdentifier);

export const isExactClientIdentifier = Schema.is(ClientIdentifier);

export const isExactClientVersion = Schema.is(ClientVersion);

export function isUnavailableModelIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.toLowerCase() === UNAVAILABLE_MODEL_IDENTIFIER;
}

export function isDeclaredModelIdentifier(value: unknown): value is string {
  return isExactModelIdentifier(value) || isUnavailableModelIdentifier(value);
}

export function isExactProviderModelIdentifier(value: unknown): value is string {
  if (typeof value !== "string") return false;
  for (let index = value.indexOf("/"); index >= 0; index = value.indexOf("/", index + 1)) {
    if (isExactProviderIdentifier(value.slice(0, index)) && isExactModelIdentifier(value.slice(index + 1))) return true;
  }
  return false;
}
