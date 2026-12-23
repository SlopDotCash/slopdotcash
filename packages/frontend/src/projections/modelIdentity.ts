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

const recordedName = (name: string): string => name.trim().toLowerCase().replace(/[ _]+/gu, "-");

/** @throws {never} */
export function modelIdentityKey(provider: string, model: string): ModelIdentityKey {
  const rawProvider = recordedName(provider);
  const normalizedProvider = Object.hasOwn(providerAliases, rawProvider) ? providerAliases[rawProvider] : rawProvider;
  const prefixes = [normalizedProvider, ...Object.keys(providerAliases).filter((alias) => providerAliases[alias] === normalizedProvider)];
  const trimmedModel = model.trim().toLowerCase();
  const slash = trimmedModel.indexOf("/");
  const lowered = slash <= 0 ? trimmedModel : `${recordedName(trimmedModel.slice(0, slash))}${trimmedModel.slice(slash)}`;
  const prefix = prefixes.find((candidate) => lowered.startsWith(`${candidate}/`));
  const unprefixed = prefix === undefined ? lowered : lowered.slice(prefix.length + 1);
  const normalizedModel = unprefixed.replaceAll(/(^|[a-z]-)(\d)-(\d)(?!\d)/gu, "$1$2.$3");
  return { provider: normalizedProvider, model: normalizedModel, key: `${normalizedProvider}/${normalizedModel}` };
}

/** @throws {never} */
export function exactModelKey(identifier: string): string | null {
  const separator = identifier.indexOf("/");
  if (separator <= 0) return null;
  const provider = identifier.slice(0, separator).trim();
  const model = identifier.slice(separator + 1).trim();
  if (provider === "" || model === "" || isUnavailableModelIdentifier(model)) return null;
  const identity = modelIdentityKey(provider, model);
  return identity.model === "" || isUnavailableModelIdentifier(identity.model) ? null : identity.key;
}

/** @throws {never} */
export function clientKey(value: string | null | undefined): string | null {
  const trimmed = value === null || value === undefined ? "" : recordedName(value);
  return trimmed === "" ? null : trimmed;
}
