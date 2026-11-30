// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
  makeRepoIndex(events: ReadonlyArray<Event>, repoRoot: string, homeDir: string): { readonly root: string };
  collectKnownSecrets(index: { readonly root: string }, homeDir: string): { readonly strings: ReadonlyArray<string>; readonly capped: boolean };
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

export async function theSessionCleanerRedactsHomeAgentCredentialFileValues(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const home = mkdtempSync(join(tmpdir(), "cleaner-home-"));
  const tokens: Record<string, string> = {
    claude: "claude-access-token-001",
    claudeRefresh: "claude-refresh-token-001",
    codexKey: "codex-openai-key-000001",
    codexToken: "codex-access-token-00001",
    codexId: "codex-id-token-0000001",
    codexRefresh: "codex-refresh-token-001",
    gemini: "gemini-access-token-0001",
    geminiRefresh: "gemini-refresh-token-0001",
    git: "git-credential-token-0001",
    wrangler: "wrangler-oauth-token-0001",
    wranglerRefresh: "wrangler-refresh-token-001",
    kube: "kube-bearer-token-0000001",
    kubeKey: "kube-client-key-b64-000001",
  };
  try {
    mkdirSync(join(home, ".claude"), { recursive: true });
    mkdirSync(join(home, ".codex"), { recursive: true });
    mkdirSync(join(home, ".gemini"), { recursive: true });
    mkdirSync(join(home, ".config", "git"), { recursive: true });
    mkdirSync(join(home, ".wrangler", "config"), { recursive: true });
    mkdirSync(join(home, ".kube"), { recursive: true });
    writeFileSync(join(home, ".claude", ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: tokens.claude, refreshToken: tokens.claudeRefresh } }));
    writeFileSync(join(home, ".codex", "auth.json"), JSON.stringify({ OPENAI_API_KEY: tokens.codexKey, tokens: { access_token: tokens.codexToken, refresh_token: tokens.codexRefresh, id_token: tokens.codexId } }));
    writeFileSync(join(home, ".gemini", "oauth_creds.json"), JSON.stringify({ access_token: tokens.gemini, refresh_token: tokens.geminiRefresh }));
    writeFileSync(join(home, ".config", "git", "credentials"), `https://octocat:${tokens.git}@github.com`);
    writeFileSync(join(home, ".wrangler", "config", "default.toml"), `oauth_token = "${tokens.wrangler}"\nrefresh_token = "${tokens.wranglerRefresh}"\n`);
    writeFileSync(join(home, ".kube", "config"), `users:\n- name: minikube\n  user:\n    token: ${tokens.kube}\n    client-key-data: ${tokens.kubeKey}\n`);
    const context = { repoRoot: templateScripts, homeDir: home, env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
    const raw: Event[] = [
      { kind: "tool_result", tool: "shell", text: `dump ${Object.values(tokens).join(" ")}` },
      { kind: "tool_result", tool: "shell", text: "plain output kept as written" },
    ];
    const known = cleaner.collectKnownSecrets(cleaner.makeRepoIndex(raw, templateScripts, home), home);
    const { events } = cleaner.cleanEvents(raw, { ...context, knownSecrets: known.strings });
    const serialized = JSON.stringify(events);
    expect(serialized).toContain("plain output kept as written");
    for (const secret of Object.values(tokens)) expect(serialized).not.toContain(secret);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
