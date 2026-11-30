// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
}

export async function theSessionCleanerRedactsKeypairArraysAndBotTokens(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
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
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const { events, counts } = cleaner.cleanEvents([
    { kind: "assistant", text: `payer ${keypair}` },
    { kind: "tool_call", tool: "shell", args: { command: `echo '${keypair}' > payer.json` } },
    { kind: "tool_result", tool: "shell", text: `{"jsonrpc":"2.0","result":${keypair},"id":1}` },
    { kind: "assistant", text: `seed ${seed}` },
    { kind: "assistant", text: `bot ${botToken} ${eightDigitBotToken}` },
    { kind: "tool_result", tool: "shell", text: `${publicKey} ${digest} [1, 2, 3] ${neitherSeedNorKeypair}` },
    { kind: "tool_result", tool: "shell", text: `lines ${aboveByteRange} ${oneAboveByte}` },
  ], context);
  const serialized = JSON.stringify(events);
  for (const secret of [keypair, seed, botToken, eightDigitBotToken]) expect(serialized).not.toContain(secret);
  for (const kept of [publicKey, digest, "[1, 2, 3]", neitherSeedNorKeypair, aboveByteRange, oneAboveByte]) expect(serialized).toContain(kept);
  expect(counts).toEqual({ CREDENTIAL: 6 });
}
