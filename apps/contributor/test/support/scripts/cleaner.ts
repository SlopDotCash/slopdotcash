// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
}

async function sessionCleaner(): Promise<{ cleaner: Cleaner; context: Record<string, unknown> }> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  return { cleaner, context };
}

export async function theSessionCleanerRedactsKeypairArraysAndBotTokens(): Promise<void> {
  const { cleaner, context } = await sessionCleaner();
  const bytes = (length: number, step: number) => JSON.stringify(Array.from({ length }, (_, i) => (step * i) % 256));
  const keypair = bytes(64, 7);
  const seed = bytes(32, 11);
  const neitherSeedNorKeypair = bytes(40, 11);
  const aboveByteRange = JSON.stringify(Array.from({ length: 64 }, (_, i) => 300 + i));
  const oneAboveByte = JSON.stringify([...Array.from({ length: 63 }, (_, i) => (7 * i) % 256), 256]);
  const botToken = `1234567890:${"A".repeat(35)}`;
  const eightDigitBotToken = `12345678:${"A".repeat(35)}`;
  const publicKey = `3F${"K".repeat(42)}`;
  const digest = "a".repeat(64);
  const zaiKey = "0123456789abcdef0123456789abcdef.AbCdEfGhIjKlMnOp";
  const suiPrivateKey = `suiprivkey1${"q".repeat(44)}`;
  const firebaseLegacyServerKey = `AAAA${"b".repeat(7)}:APA91b${"C".repeat(120)}`;
  const alchemyDefaultKey = "_gg7wSSi0KMBsdKnGVfHDueq6xMB9EkC";
  const alchemyHexKey = "a1b2c3d4".repeat(4);
  const azureAccountKey = `eByt${"d".repeat(40)}==`;
  const alchemyUrlWithoutKey = "https://eth-mainnet.g.alchemy.com/v2/";
  const alchemyShortSegment = "https://g.alchemy.com/v2/a1b2c3d4";
  const alchemyLongSegment = `https://g.alchemy.com/v2/${"0".repeat(64)}`;
  const { events, counts } = cleaner.cleanEvents([
    { kind: "assistant", text: `payer ${keypair}` },
    { kind: "tool_call", tool: "shell", args: { command: `echo '${keypair}' > payer.json` } },
    { kind: "tool_result", tool: "shell", text: `{"jsonrpc":"2.0","result":${keypair},"id":1}` },
    { kind: "assistant", text: `seed ${seed}` },
    { kind: "assistant", text: `bot ${botToken} ${eightDigitBotToken}` },
    { kind: "tool_result", tool: "shell", text: `${publicKey} ${digest} [1, 2, 3] ${neitherSeedNorKeypair}` },
    { kind: "tool_result", tool: "shell", text: `lines ${aboveByteRange} ${oneAboveByte}` },
    { kind: "assistant", text: `config ${zaiKey} ${suiPrivateKey} ${firebaseLegacyServerKey}` },
    { kind: "tool_call", tool: "shell", args: { command: `AZURE_STORAGE_CONNECTION_STRING="DefaultEndpointsProtocol=https;AccountName=st;AccountKey=${azureAccountKey};EndpointSuffix=core.windows.net"` } },
    { kind: "tool_call", tool: "shell", args: { command: `az storage container list --account-key ${azureAccountKey}` } },
    { kind: "tool_result", tool: "shell", text: `rpc ${alchemyUrlWithoutKey} ${alchemyShortSegment} ${alchemyLongSegment} https://eth-mainnet.g.alchemy.com/v2/${alchemyDefaultKey} https://g.alchemy.com/v2/${alchemyHexKey}` },
    { kind: "tool_result", tool: "shell", text: `build 0123456789abcdef0123456789abcdef.ZYXWVUTSRQPONMLKQ` },
  ], context);
  const serialized = JSON.stringify(events);
  for (const secret of [keypair, seed, botToken, eightDigitBotToken, zaiKey, suiPrivateKey, firebaseLegacyServerKey, azureAccountKey, alchemyDefaultKey, alchemyHexKey]) expect(serialized).not.toContain(secret);
  for (const kept of [publicKey, digest, "[1, 2, 3]", neitherSeedNorKeypair, aboveByteRange, oneAboveByte, "AccountName=st", "EndpointSuffix=core.windows.net", alchemyUrlWithoutKey, alchemyShortSegment, alchemyLongSegment, "0123456789abcdef0123456789abcdef.ZYXWVUTSRQPONMLKQ"]) expect(serialized).toContain(kept);
  expect(counts).toEqual({ CREDENTIAL: 13 });
}

export async function theSessionCleanerScansALongDottedRunInBoundedTime(): Promise<void> {
  const { cleaner, context } = await sessionCleaner();
  const dottedRun = "a.".repeat(128_000);
  const started = performance.now();
  const { events, counts } = cleaner.cleanEvents([{ kind: "tool_result", tool: "shell", text: dottedRun }], context);
  expect(performance.now() - started).toBeLessThan(2_000);
  expect(events).toEqual([{ kind: "tool_result", tool: "shell", text: dottedRun }]);
  expect(counts).toEqual({});
}
