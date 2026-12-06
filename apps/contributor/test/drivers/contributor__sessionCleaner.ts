// spec/contributor/sessionCleaner.md, "Only an openly licensed in-repo tracked read or name-only listing is kept"
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Driver, Options } from "../../gen/contributor__sessionCleaner.conformance.ts";
import type { Cleaner, Event } from "../../gen/contributor__sessionCleaner.ts";
import { templateScripts } from "../support/scripts/fixture.ts";

interface ReaderEvent {
  readonly kind: "tool_result";
  readonly tool: string;
  readonly call: { readonly name: string; readonly input: Readonly<Record<string, string>> };
  readonly path?: string;
  readonly text: string;
}

interface Exported {
  writeCleanedSession(raw: ReadonlyArray<ReaderEvent>, source: string, opts: Readonly<Record<string, unknown>>): Promise<unknown>;
}

type Classify = Extract<Event, { readonly type: "classify" }>;

const exporter = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Exported;
const root = realpathSync(mkdtempSync(join(tmpdir(), "slop-cleaner-driver-")));
const repo = join(root, "repo");
const home = join(root, "home");
const outside = join(home, "outside.txt");
mkdirSync(join(repo, "src"), { recursive: true });
mkdirSync(home);
writeFileSync(join(repo, "src", "app.js"), "export const app = 1\n");
writeFileSync(join(repo, "src", "draft.js"), "export const draft = 2\n");
writeFileSync(outside, "outside the repository\n");
for (const args of [["init", "-q"], ["add", "src/app.js"]]) {
  const ran = spawnSync("git", ["-C", repo, ...args]);
  if (ran.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${ran.stderr.toString("utf8")}`);
}

const licence = (licensed: boolean) => () => Promise.resolve(Response.json({ license: { spdx_id: licensed ? "MIT" : "NOASSERTION" } }));

const recorded = (event: Classify): ReaderEvent => {
  const named = event.outside ? `\n${outside}` : "";
  if (event.nameOnly) {
    const listing = !event.inside
      ? { command: "ls $SOURCES", output: "app.js" }
      : event.tracked ? { command: "ls src/app.js", output: "src/app.js" } : { command: "ls src", output: "app.js\ndraft.js" };
    return { kind: "tool_result", tool: "Bash", call: { name: "Bash", input: { command: listing.command } }, text: `${listing.output}${named}` };
  }
  if (!event.inside) return { kind: "tool_result", tool: "Read", call: { name: "Read", input: {} }, text: `export const app = 1${named}` };
  const path = event.tracked ? "src/app.js" : "src/draft.js";
  return { kind: "tool_result", tool: "Read", call: { name: "Read", input: { file_path: path } }, path, text: `${readFileSync(join(repo, path), "utf8").trimEnd()}${named}` };
};

let state: Cleaner | undefined;
let exported = 0;

const cleaned = async (event: Classify): Promise<Cleaner> => {
  const sent = recorded(event);
  const outPath = join(root, "exports", `${exported++}.jsonl`);
  await exporter.writeCleanedSession([sent], "client-file", {
    repo: "example/project",
    fetchImpl: licence(event.licensed),
    repoRoot: repo,
    homeDir: home,
    env: { USER: "contributor" },
    outPath,
    client: "claude-code",
    clientVersion: "2.0.0",
    provider: "anthropic",
    model: "claude-opus-4-1",
    startCommit: null,
    endCommit: null,
  });
  const [header, written] = readFileSync(outPath, "utf8").trimEnd().split("\n").map((line) => JSON.parse(line) as Readonly<Record<string, unknown>>);
  return {
    licensed: header?.repoFilesKept === true,
    tracked: event.tracked,
    nameOnly: event.nameOnly,
    inside: event.inside,
    outside: event.outside,
    outcome: written?.text === sent.text ? "CleanKept" : "CleanRedacted",
  };
};

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    state = undefined;
  },
  dispatch: async (_key, event) => {
    if (state !== undefined) return "refused";
    state = await cleaned(event);
    return "accepted";
  },
  observe: () => state ?? { licensed: false, tracked: false, nameOnly: false, inside: false, outside: false, outcome: "CleanPending" },
  [Symbol.asyncDispose]: () => {
    rmSync(root, { recursive: true, force: true });
    return Promise.resolve();
  },
};

export const options: Options = { keys: ["export"] };
