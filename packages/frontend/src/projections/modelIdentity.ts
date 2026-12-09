// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"; spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"; spec/points/seasons.md, "The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients"
import { isUnavailableModelIdentifier } from "@repo/contributor/identity/model";

const providerAliases: Readonly<Record<string, string>> = {
  "openai-codex": "openai",
  "z.ai": "zai",
  "z-ai": "zai",
  "moonshot-ai": "moonshotai",
  spacexai: "xai",
  "x-ai": "xai",
};

export interface ModelIdentityKey {
  readonly provider: string;
  readonly model: string;
  readonly key: string;
}

/** @throws {never} */
export function modelIdentityKey(provider: string, model: string): ModelIdentityKey {
  const rawProvider = provider.trim().toLowerCase();
  const normalizedProvider = Object.hasOwn(providerAliases, rawProvider) ? providerAliases[rawProvider] : rawProvider;
  const prefixes = [normalizedProvider, ...Object.keys(providerAliases).filter((alias) => providerAliases[alias] === normalizedProvider)];
  const lowered = model.trim().toLowerCase();
  const prefix = prefixes.find((candidate) => lowered.startsWith(`${candidate}/`));
  const unprefixed = prefix === undefined ? lowered : lowered.slice(prefix.length + 1);
  const normalizedModel = unprefixed.replaceAll(/(^|[a-z]-)(\d)-(\d)(?!\d)/gu, "$1$2.$3");
  return { provider: normalizedProvider, model: normalizedModel, key: `${normalizedProvider}/${normalizedModel}` };
}

/** @throws {never} */
export function exactModelKey(identifier: string): string | null {
  const separator = identifier.indexOf("/");
  if (separator === -1) return null;
  const provider = identifier.slice(0, separator).trim();
  const model = identifier.slice(separator + 1).trim();
  if (provider === "" || model === "" || isUnavailableModelIdentifier(model)) return null;
  const key = modelIdentityKey(provider, model).key;
  const keySeparator = key.indexOf("/");
  if (keySeparator === -1) return null;
  const normalizedModel = key.slice(keySeparator + 1).trim();
  if (normalizedModel === "" || isUnavailableModelIdentifier(normalizedModel)) return null;
  return key;
}

/** @throws {never} */
export function clientKey(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase() ?? "";
  return trimmed === "" ? null : trimmed;
}
