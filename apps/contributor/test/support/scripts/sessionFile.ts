// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

interface Exported {
  readonly path: string;
  readonly source: string;
}

interface Exporter {
  exportSession(options: Record<string, unknown>): Promise<Exported>;
}

const marker = "slop-run:run_01JAAAAAAAAAAAAAAAAAAAAAAA";
const at = (second: number) => `2026-12-01T10:00:0${second}.000Z`;

const sessionLines = [
  { type: "assistant", timestamp: at(1), message: { content: [{ type: "tool_use", id: "start", name: "Bash", input: { command: "node scripts/run-receipt.mjs start --lane fixture" } }] } },
  { type: "user", timestamp: at(2), message: { content: [{ type: "tool_result", tool_use_id: "start", content: `Project run started.\n${marker}` }] } },
  { type: "assistant", timestamp: at(3), message: { content: [{ type: "text", text: "Reproducing the defect first." }] } },
  { type: "assistant", timestamp: at(3), isSidechain: true, message: { content: [{ type: "text", text: "A subagent's own note." }] } },
  { type: "assistant", timestamp: at(4), message: { content: [{ type: "tool_use", id: "status", name: "Bash", input: { command: "git status --short" } }] } },
  { type: "user", timestamp: at(5), message: { content: [{ type: "tool_result", tool_use_id: "status", content: "" }] } },
].map((line) => JSON.stringify(line)).join("\n");

export async function theSessionExportReadsEveryClaudeCodeConfigurationRoot(): Promise<void> {
  const exporter = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Exporter;
  const home = mkdtempSync(join(tmpdir(), "slop-session-roots-"));
  try {
    const repoRoot = join(home, "repository");
    mkdirSync(repoRoot);
    const exportFrom = async (configurationRoot: string, env: Record<string, string>) => {
      const directory = join(configurationRoot, "projects", "-repository");
      mkdirSync(directory, { recursive: true });
      const sessionPath = join(directory, "session.jsonl");
      writeFileSync(sessionPath, `${sessionLines}\n`);
      try {
        return await exporter.exportSession({
          outPath: join(home, "session.ndjson"),
          marker,
          homeDir: home,
          env,
          repo: "example/project",
          repoRoot,
          fetchImpl: () => Promise.resolve(new Response("{}", { status: 404 })),
          client: "claude-code",
          clientVersion: "2.0.0",
          provider: "anthropic",
          model: "claude-fixture-1",
          startedAt: at(0),
          startCommit: null,
          endCommit: "a".repeat(40),
        });
      } finally {
        rmSync(sessionPath);
      }
    };
    for (const [label, configurationRoot, env] of [
      ["~/.claude", join(home, ".claude"), {}],
      ["~/.config/claude", join(home, ".config", "claude"), {}],
      ["CLAUDE_CONFIG_DIR", join(home, "configured-claude"), { CLAUDE_CONFIG_DIR: join(home, "configured-claude") }],
      ["XDG_CONFIG_HOME", join(home, "xdg-config", "claude"), { XDG_CONFIG_HOME: join(home, "xdg-config") }],
    ] as const) {
      const exported = await exportFrom(configurationRoot, env);
      expect(exported.source, label).toBe("client-file");
      const [header, ...events] = readFileSync(exported.path, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(header).toMatchObject({ format: "slop-session-v1", client: "claude-code", startedAt: at(2), endedAt: at(5) });
      expect(events.map((event) => event.kind)).toEqual(["tool_result", "assistant", "tool_call", "tool_result"]);
    }
    const relativeParent = join(process.cwd(), ".cache");
    mkdirSync(relativeParent, { recursive: true });
    const relativeRoot = mkdtempSync(join(relativeParent, "slop-rel-xdg-"));
    try {
      const ignored = await exportFrom(join(relativeRoot, "claude"), { XDG_CONFIG_HOME: relative(process.cwd(), relativeRoot) });
      expect(ignored.source, "a relative XDG_CONFIG_HOME").toBe("fallback-needed");
    } finally {
      rmSync(relativeRoot, { recursive: true, force: true });
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export async function theSessionExportRedactsAgentCredentialsUnderEveryConfigurationRoot(): Promise<void> {
  const exporter = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Exporter;
  const home = mkdtempSync(join(tmpdir(), "slop-session-credentials-"));
  try {
    const repoRoot = join(home, "repository");
    mkdirSync(repoRoot);
    const claudeConfig = join(home, "configured-claude");
    const codexHome = join(home, "configured-codex");
    const xdgConfig = join(home, "xdg-config");
    const tokens = {
      xdgConfigAccess: "xdg-config-claude-access-01",
      xdgConfigRefresh: "xdg-config-claude-refresh-01",
      xdgGh: "xdg-config-gh-oauth-token-01",
      xdgGit: "xdg-config-git-token-000001",
      xdgAccess: "xdg-claude-access-token-001",
      xdgRefresh: "xdg-claude-refresh-token-001",
      configuredAccess: "configured-claude-access-001",
      configuredRefresh: "configured-claude-refresh-001",
      codexKey: "configured-codex-key-000001",
      codexRefresh: "configured-codex-refresh-0001",
    };
    for (const directory of [join(home, ".config", "claude"), claudeConfig, codexHome, join(xdgConfig, "claude"), join(xdgConfig, "gh"), join(xdgConfig, "git")]) mkdirSync(directory, { recursive: true });
    writeFileSync(join(xdgConfig, "claude", ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: tokens.xdgConfigAccess, refreshToken: tokens.xdgConfigRefresh } }));
    writeFileSync(join(xdgConfig, "gh", "hosts.yml"), `github.com:\n    oauth_token: ${tokens.xdgGh}\n    user: octocat\n`);
    writeFileSync(join(xdgConfig, "git", "credentials"), `https://octocat:${tokens.xdgGit}@github.com\n`);
    writeFileSync(join(home, ".config", "claude", ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: tokens.xdgAccess, refreshToken: tokens.xdgRefresh } }));
    writeFileSync(join(claudeConfig, ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: tokens.configuredAccess, refreshToken: tokens.configuredRefresh } }));
    writeFileSync(join(codexHome, "auth.json"), JSON.stringify({ OPENAI_API_KEY: tokens.codexKey, tokens: { refresh_token: tokens.codexRefresh } }));
    const directory = join(claudeConfig, "projects", "-repository");
    mkdirSync(directory, { recursive: true });
    const leaked = JSON.stringify({ type: "assistant", timestamp: at(6), message: { content: [{ type: "text", text: `The stored tokens are ${Object.values(tokens).join(" ")}` }] } });
    writeFileSync(join(directory, "session.jsonl"), `${sessionLines}\n${leaked}\n`);
    const exported = await exporter.exportSession({
      outPath: join(home, "session.ndjson"),
      marker,
      homeDir: home,
      env: { CLAUDE_CONFIG_DIR: claudeConfig, CODEX_HOME: codexHome, XDG_CONFIG_HOME: xdgConfig },
      repo: "example/project",
      repoRoot,
      fetchImpl: () => Promise.resolve(new Response("{}", { status: 404 })),
      client: "claude-code",
      clientVersion: "2.0.0",
      provider: "anthropic",
      model: "claude-fixture-1",
      startedAt: at(0),
      startCommit: null,
      endCommit: "a".repeat(40),
    });
    expect(exported.source).toBe("client-file");
    const written = readFileSync(exported.path, "utf8");
    expect(written).toContain("Reproducing the defect first.");
    expect(written).toContain("The stored tokens are");
    expect(Object.values(tokens).filter((token) => written.includes(token))).toEqual([]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export async function theSessionExportReadsEveryCodexSessionRoot(): Promise<void> {
  const exporter = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Exporter;
  const home = mkdtempSync(join(tmpdir(), "slop-codex-roots-"));
  try {
    const repoRoot = join(home, "repository");
    mkdirSync(repoRoot);
    const rolloutLines = (cwd: string) => [
      { timestamp: at(0), type: "session_meta", payload: { id: "0f1e2d3c4b5a6f7e", cwd, originator: "codex-tui", cli_version: "0.174.0" } },
      { timestamp: at(1), type: "response_item", payload: { type: "custom_tool_call", name: "exec", call_id: "start", input: JSON.stringify({ command: ["bash", "-lc", "node scripts/run-receipt.mjs start --lane fixture"] }) } },
      { timestamp: at(2), type: "response_item", payload: { type: "custom_tool_call_output", call_id: "start", output: [{ type: "input_text", text: `Project run started.\n${marker}` }] } },
      { timestamp: at(3), type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "# AGENTS.md\nHarvested client harness text." }] } },
      { timestamp: at(3), type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Reproducing the defect first." }] } },
      { timestamp: at(4), type: "response_item", payload: { type: "custom_tool_call", name: "exec", call_id: "status", input: JSON.stringify({ command: ["bash", "-lc", "git status --short"] }) } },
      { timestamp: at(5), type: "response_item", payload: { type: "custom_tool_call_output", call_id: "status", output: "" } },
      { timestamp: at(6), type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 } } } },
    ].map((line) => JSON.stringify(line)).join("\n");
    const exportFrom = async (sessionRoot: string, env: Record<string, string>) => {
      const day = join(sessionRoot, "sessions", "2026", "12", "01");
      mkdirSync(day, { recursive: true });
      const rolloutPath = join(day, "rollout-2026-12-01T10-00-00-0123456789abcdef0123456789abcdef.jsonl");
      writeFileSync(rolloutPath, `${rolloutLines(repoRoot)}\n`);
      try {
        return await exporter.exportSession({
          outPath: join(home, "session.ndjson"),
          marker,
          homeDir: home,
          env,
          repo: "example/project",
          repoRoot,
          fetchImpl: () => Promise.resolve(new Response("{}", { status: 404 })),
          client: "codex",
          clientVersion: "0.174.0",
          provider: "openai",
          model: "codex-fixture-1",
          startedAt: at(0),
          startCommit: null,
          endCommit: "a".repeat(40),
        });
      } finally {
        rmSync(rolloutPath);
      }
    };
    for (const [label, codexHome, env] of [
      ["~/.codex", join(home, ".codex"), {}],
      ["CODEX_HOME", join(home, "configured-codex"), { CODEX_HOME: join(home, "configured-codex") }],
    ] as const) {
      const exported = await exportFrom(codexHome, env);
      expect(exported.source, label).toBe("client-file");
      const [header, ...events] = readFileSync(exported.path, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(header).toMatchObject({ format: "slop-session-v1", client: "codex", detectedClient: "codex", startedAt: at(2), endedAt: at(5) });
      expect(events.map((event) => event.kind)).toEqual(["tool_result", "assistant", "tool_call", "tool_result"]);
      const [, , statusCall, statusResult] = events;
      expect(statusCall).toMatchObject({ kind: "tool_call", tool: "exec" });
      expect(statusResult).toMatchObject({ kind: "tool_result", text: "" });
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
