// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { repoRoot } from "@repo/platform/testing/paths";
import { expect } from "vitest";
import { nodeAsync, templateScripts } from "./fixture.ts";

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

export async function theSessionCleanerRedactsDriveLetterPathsOutsideTheRepositoryFromAnyWorkingDirectory(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const redacted = "[REDACTED:OUTSIDE_REPO]";
  const outside = [
    { kind: "assistant", text: "opened D:\\keys\\wallet.json ok" },
    { kind: "tool_call", tool: "shell", args: { command: "type D:/keys/wallet.json" } },
    { kind: "tool_result", tool: "shell", path: "D:\\keys\\wallet.json", text: "contents" },
  ];
  const outsideReplaced = {
    events: [
      { kind: "assistant", text: redacted },
      { kind: "tool_call", tool: "shell", args: redacted },
      { kind: "tool_result", tool: "shell", path: redacted, text: redacted },
    ],
    counts: { OUTSIDE_REPO: 3 },
  };
  const posix = { repoRoot, homeDir: join(repoRoot, "home"), knownSecrets: [], env: {}, userName: "alice", keepRepoFiles: true, isRepoFile: () => true };
  expect(cleaner.cleanEvents(outside, posix)).toEqual(outsideReplaced);
  const windows = { ...posix, repoRoot: "C:\\work\\repo", homeDir: "C:\\Users\\alice" };
  expect(cleaner.cleanEvents(outside, windows)).toEqual(outsideReplaced);
  const kept = { kind: "assistant", text: "edited C:\\work\\repo\\packages\\cli\\src\\index.ts ok" };
  expect(cleaner.cleanEvents([kept], windows)).toEqual({ events: [{ kind: "assistant", text: "edited packages/cli/src/index.ts ok" }], counts: {} });
}

export async function theSessionCleanerKeepsInRepositoryContentUnderWindowsPathSemantics(): Promise<void> {
  const ran = await nodeAsync([join(import.meta.dirname, "windows-cleaner.mjs"), templateScripts]);
  expect(ran.status, ran.stderr).toBe(0);
  const { roots, redacted, results } = JSON.parse(ran.stdout) as {
    roots: ReadonlyArray<string>;
    redacted: string;
    results: Record<string, unknown>;
  };
  const expected = {
    events: [
      { kind: "assistant", text: "edited packages/cli/src/index.ts ok" },
      { kind: "assistant", text: "edited packages/cli/src/index.ts ok" },
      { kind: "tool_result", path: "src/main.ts", text: "export {};" },
      { kind: "tool_call", tool: "shell", args: { path: "src\\main.ts" } },
      { kind: "tool_call", tool: "shell", args: redacted },
      { kind: "tool_call", tool: "shell", args: redacted },
    ],
    counts: { OUTSIDE_REPO: 2 },
    repoFiles: [true, true, false],
    filesUnder: [true, false],
  };
  expect(results).toEqual(Object.fromEntries(roots.map((root) => [root, expected])));
}
