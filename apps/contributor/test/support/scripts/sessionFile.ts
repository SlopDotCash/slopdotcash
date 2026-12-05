// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
    ] as const) {
      const exported = await exportFrom(configurationRoot, env);
      expect(exported.source, label).toBe("client-file");
      const [header, ...events] = readFileSync(exported.path, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(header).toMatchObject({ format: "slop-session-v1", client: "claude-code", startedAt: at(2), endedAt: at(5) });
      expect(events.map((event) => event.kind)).toEqual(["tool_result", "assistant", "tool_call", "tool_result"]);
    }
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
