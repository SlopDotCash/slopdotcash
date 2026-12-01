import { registerHooks } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const [, , scripts] = process.argv;
const cleaner = pathToFileURL(join(scripts, "session-export.mjs")).href;
const shim = pathToFileURL(join(import.meta.dirname, "win32-path.mjs")).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === "node:path" && context.parentURL === cleaner
      ? { url: shim, format: "module", shortCircuit: true }
      : nextResolve(specifier, context);
  },
});
const { cleanEvents, makeRepoIndex } = await import(cleaner);
const redacted = "[REDACTED:OUTSIDE_REPO]";
const homeDir = "C:\\Users\\alice";
const events = [
  { kind: "assistant", text: "edited C:\\work\\repo\\packages\\cli\\src\\index.ts ok" },
  { kind: "assistant", text: "edited C:/work/repo/packages/cli/src/index.ts ok" },
  { kind: "tool_call", tool: "shell", args: { path: "src\\main.ts" } },
  { kind: "tool_call", tool: "shell", args: { path: "D:\\keys\\wallet.json" } },
  { kind: "tool_call", tool: "shell", args: { path: "C:\\work\\other\\x.ts" } },
];
const listing = (_cwd, args) => (args[0] === "ls-files" ? { status: 0, stdout: "src/main.ts\0" } : { status: 1, stdout: "" });
const under = (repoRoot) => {
  const context = { repoRoot, homeDir, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const index = makeRepoIndex(events, repoRoot, homeDir, listing);
  return {
    ...cleanEvents(events, context),
    repoFiles: [index.isRepoFile("C:/work/repo/src/main.ts"), index.isRepoFile("C:\\work\\repo\\src\\main.ts"), index.isRepoFile("C:/work/other/x.ts")],
    filesUnder: [index.hasFilesUnder("C:/work/repo/src"), index.hasFilesUnder("C:/work/repo/docs")],
  };
};
const results = {};
for (const repoRoot of ["C:\\work\\repo", "C:/work/repo"]) results[repoRoot] = under(repoRoot);
process.stdout.write(`${JSON.stringify({ events, redacted, results })}\n`);
