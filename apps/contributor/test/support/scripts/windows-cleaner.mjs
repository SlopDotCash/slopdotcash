import { registerHooks } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const [, , scripts] = process.argv;
const cleaner = pathToFileURL(join(scripts, "session-export.mjs")).href;
const shims = new Map([
  ["node:path", pathToFileURL(join(import.meta.dirname, "win32-path.mjs")).href],
  ["node:fs", pathToFileURL(join(import.meta.dirname, "win32-fs.mjs")).href],
]);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL !== cleaner || !shims.has(specifier)) return nextResolve(specifier, context);
    return { url: shims.get(specifier), format: "module", shortCircuit: true };
  },
});
const { cleanEvents, makeRepoIndex } = await import(cleaner);

const redacted = "[REDACTED:OUTSIDE_REPO]";
const homeDir = "C:\\Users\\alice";
const roots = ["C:\\work\\repo", "C:/work/repo", "c:\\work\\repo", `${homeDir}\\clients\\acme\\repo`];
const slashes = (p) => p.replaceAll("\\", "/");
const events = (repoRoot) => {
  const back = repoRoot.replaceAll("/", "\\");
  const fwd = slashes(repoRoot);
  return [
    { kind: "assistant", text: `edited ${back}\\packages\\cli\\src\\index.ts ok` },
    { kind: "assistant", text: `edited ${fwd}/packages/cli/src/index.ts ok` },
    { kind: "tool_result", path: `${back}\\src\\main.ts`, text: "export {};" },
    { kind: "tool_call", tool: "shell", args: { path: "src\\main.ts" } },
    { kind: "tool_call", tool: "shell", args: { path: "D:\\keys\\wallet.json" } },
    { kind: "tool_call", tool: "shell", args: { path: "C:\\work\\other\\x.ts" } },
  ];
};
const listing = (_cwd, args) => (args[0] === "ls-files" ? { status: 0, stdout: "src/main.ts\0" } : { status: 1, stdout: "" });
const under = (repoRoot) => {
  const fwd = slashes(repoRoot);
  const context = { repoRoot, homeDir, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const index = makeRepoIndex(events(repoRoot), repoRoot, homeDir, listing);
  return {
    ...cleanEvents(events(repoRoot), context),
    repoFiles: [
      index.isRepoFile(`${fwd}/src/main.ts`),
      index.isRepoFile(`${repoRoot}\\src\\main.ts`),
      index.isRepoFile("C:/work/other/x.ts"),
    ],
    filesUnder: [index.hasFilesUnder(`${fwd}/src`), index.hasFilesUnder(`${fwd}/docs`)],
  };
};
const results = {};
for (const repoRoot of roots) results[repoRoot] = under(repoRoot);
process.stdout.write(`${JSON.stringify({ roots, redacted, results })}\n`);
