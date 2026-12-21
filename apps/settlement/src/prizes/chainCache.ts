// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import type { Cache, CacheStorage } from "@repo/platform/bindings";

declare const caches: CacheStorage | undefined;

const lifetimeSeconds = 60;

/** @throws {never} */
export function prizeChainCache(): Cache | undefined {
  return typeof caches === "undefined" ? undefined : caches.default;
}

/** @throws {never} */
export function prizeChainKey(network: string, vault: string): string {
  const cleanNetwork = network.trim();
  const cleanVault = vault.trim();
  return `https://prize-chain.invalid/${encodeURIComponent(cleanNetwork)}/${encodeURIComponent(cleanVault.startsWith("0x") ? cleanVault.toLowerCase() : cleanVault)}`;
}

export async function cachedText(cache: Cache, key: string): Promise<string | undefined> {
  const found = await cache.match(key);
  return found === undefined ? undefined : await found.text();
}

export async function keepText(cache: Cache, key: string, text: string): Promise<void> {
  await cache.put(key, new Response(text, { headers: { "content-type": "application/json", "cache-control": `max-age=${lifetimeSeconds}` } }));
}
