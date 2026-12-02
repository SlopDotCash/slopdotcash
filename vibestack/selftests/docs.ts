import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { isSeq, parseDocument } from "yaml";
import { LIB_FILE } from "../prove.ts";
import { bin, exec } from "../run.ts";
import { scanSpec } from "../scan.ts";
import { filesUnder } from "../util.ts";
import { exampleCheckKeys } from "./examples.ts";
import { PACKED, toolShards } from "./tools.ts";

const project = path.resolve(import.meta.dirname, "../..");
const read = (file: string, from = project): string => fs.readFileSync(path.join(from, file), "utf8");
const toolSource = "vibestack/selftest.ts";
const docsSource = "vibestack/selftests/docs.ts";
const examplesSource = "vibestack/selftests/examples.ts";
const toolMetadata = "vibestack/selftests/tools.ts";
const EXAMPLES = "examples";

async function runPool<T>(limit: number, jobs: readonly (() => Promise<T>)[]): Promise<T[]> {
  const results = new Array<T>(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const index = next++;
      results[index] = await jobs[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  return results;
}

describe("the documents name what exists", { concurrency: 4 }, () => {
  const DOCS = ["AGENTS.md", "SPEC.md", "README.md", "CONTRIBUTING.md", ...filesUnder(project, ".agents/skills").filter((file) => file.endsWith(".md"))];
  const manifest = (dir: string): Record<string, Record<string, string> | undefined> => JSON.parse(read(path.join(dir, "package.json")));
  const within = (dir: string) => fs.existsSync(path.join(project, dir)) ? fs.readdirSync(path.join(project, dir), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `${dir}/${e.name}`) : [];

  const trackedEntries = async () => {
    const listed = await exec("git", ["ls-files", "--stage", "-z"], project);
    assert.equal(listed.status, 0, listed.stderr);
    return listed.stdout.split("\0").filter(Boolean).map((entry) => {
      const tab = entry.indexOf("\t");
      const [mode, object] = entry.slice(0, tab).split(" ");
      return { mode, object, file: entry.slice(tab + 1) };
    });
  };

  test("every repository path, pnpm script and link in the documents and skills leads somewhere", () => {
    const workspace = ["packages", "template/packages", "template/apps"].flatMap(within).filter((dir) => fs.existsSync(path.join(project, dir, "package.json")));
    // What pnpm itself provides, and what a document proposes rather than names.
    const scripts = new Set(["install", "exec", "add", "pack", "create", "dlx", "publish", "vibestack", ...["", "template", ...workspace, ...within(EXAMPLES)].flatMap((dir) => Object.keys(manifest(dir).scripts ?? {}))]);
    const vibestackExports = new Set(Object.keys(manifest("packages/vibestack").exports ?? {}).filter((key) => key.startsWith("./")).map((key) => `vibestack/${key.slice(2)}`));
    const proposed = [
      "apps/billing",
      "packages/billing",
      "apps/app",
      "packages/cli",
      "packages/cli/src/commands",
      "packages/cli/src/commands/index.ts",
      "packages/cli/src/commands/deploy.ts",
      "packages/cli/test",
      "packages/ui",
      "packages/design-system",
      "packages/plugin-assistant",
      ".agents/.vibestack-manifest.json",
      "vibestack/README.md",
      "vibestack/LICENSE",
    ];
    // A heading as GitHub links to it.
    const anchors = (file: string) => read(file).split("\n").flatMap((line) => /^#{1,6} /.test(line) ? [line.replace(/^#+ /, "").toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-")] : []);
    const lost = DOCS.flatMap((doc) => {
      const lines = scanSpec(read(doc));
      const prose = lines.filter((line) => ["story", "rule", "prose"].includes(line.kind)).map((line) => line.text);
      const code = [...lines.filter((line) => ["quint", "fenced"].includes(line.kind)).map((line) => line.text), ...prose.flatMap((line) => [...line.matchAll(/(`+)(.+?)\1/g)].map((m) => m[2]))];
      const links = [...prose.join("\n").replace(/(`+).+?\1/g, "").matchAll(/\]\((?!https?:)([^)#\s]*)(?:#([^)\s]*))?\)/g)].filter(([, file, anchor]) => {
        const target = file ? path.join(path.dirname(doc), file) : doc;
        return !fs.existsSync(path.join(project, target)) || (anchor && !anchors(target).includes(anchor));
      }).map((m) => m[0]);
      // gen/ and generated/ are written by the tools, so a fresh checkout has none; packages/vibestack/src/gen/ is the translator's source.
      const paths = code.flatMap((span) => [...span.matchAll(/(?<![\w./-])((?:vibestack|docs|packages|apps|template|examples|selftest|\.github|\.agents|\.claude)\/[\w./@-]*)(?![\w<*{…])/g)].map((m) => m[1].replace(/[.:]+$/, "")))
        .filter((file) => !fs.existsSync(path.join(project, file)) && !proposed.includes(file) && !vibestackExports.has(file) && !/^(?!packages\/vibestack\/src\/gen\/).*\/(gen|generated)(\/|$)/.test(file));
      const commands = code.flatMap((span) => [...span.matchAll(/\bpnpm ([a-z][\w:-]*)/g)].map((m) => m[1])).filter((script) => !scripts.has(script)).map((script) => `pnpm ${script}`);
      return [...links, ...paths, ...commands].map((what) => `${doc}: ${what}`);
    });
    assert.deepEqual([...new Set(lost)], []);
  });

  test("the prove skill lists everything the proof library declares", () => {
    const skill = read(".agents/skills/prove/SKILL.md");
    const declared = [...fs.readFileSync(LIB_FILE, "utf8").matchAll(/^\s*(?:ghost )?(?:lemma|function|predicate) (\w+)/gm)].map((m) => m[1]);
    assert.ok(declared.length > 30, "vibestack/proof/lib.dfy declares its lemmas one to a line");
    assert.deepEqual(declared.filter((name) => !skill.includes(`\`${name}\``)), []);
  });

  test("each example pins Effect, VibeLang, Vite and Vitest where the tools do", () => {
    const pins = (dir: string) => Object.entries({ ...manifest(dir).dependencies, ...manifest(dir).devDependencies }).filter(([name]) => /^(@effect\/.+|effect|vibelang.*|vite|vitest)$/.test(name));
    const root = Object.fromEntries(pins(""));
    assert.deepEqual(within(EXAMPLES).flatMap((dir) => pins(dir).filter(([name, version]) => root[name] !== version).map(([name, version]) => `${dir}: ${name} ${version}, the tools ${root[name]}`)), []);
  });

  test("each selftest task is cached by what its tests read: the documents by every file they can name, the examples by theirs and the tools, the rest by all but the other examples; no workspace task by the selftest; every test runs in exactly one task, a new one in the rest, and each task of verify in exactly one job of CI", async () => {
    const turbo = bin("turbo", project);
    const { scripts }: { scripts: Record<string, string> } = JSON.parse(read("package.json"));
    const listed = (script: string) => scripts[script].split(" ").slice(3);
    const selftests = Object.keys(scripts).filter((script) => script.startsWith("selftest:")).sort();
    const shards = selftests.filter((script) => script.startsWith("selftest:tools:"));
    const dry = await exec(turbo, ["run", ...listed("selftest"), "--dry=json", "--cache=local:w"], project, { ...process.env, TURBO_TELEMETRY_DISABLED: "1" });
    assert.equal(dry.status, 0, dry.stderr);
    const plan: { globalCacheInputs: { files: Record<string, string> }; tasks: { taskId: string; inputs: Record<string, string> }[] } = JSON.parse(dry.stdout);
    const global = Object.keys(plan.globalCacheInputs.files);
    const [docs, examples, ...tools] = ["selftest:docs", "selftest:examples", ...shards].map((task) => new Set([...global, ...Object.keys(plan.tasks.find((t) => t.taskId === `//#${task}`)!.inputs)]));
    const tracked = (await trackedEntries()).filter(({ mode, file }) =>
      mode !== "160000" && fs.lstatSync(path.join(project, file), { throwIfNoEntry: false })?.isFile()).map(({ file }) => file);
    const missed = (hashed: Set<string>, read: (file: string) => boolean) => tracked.filter((file) => read(file) && !hashed.has(file));
    const workspace = (file: string) => /^(template\/|packages\/create-vibestack\/|apps\/)/.test(file);
    const [shardA, shardB, packed] = tools;
    const shardInput = (file: string) => ![docsSource, examplesSource].includes(file)
      && (/^(packages\/vibestack\/|selftest\/|examples\/order\/)/.test(file)
        || ["package.json", "tsconfig.json", "tsconfig.base.json", "turbo.json", "pnpm-workspace.yaml", "pnpm-lock.yaml", ".nvmrc"].includes(file));
    const toolInput = (file: string) => ![docsSource, examplesSource].includes(file)
      && ((!workspace(file) && !file.startsWith("patches/") && PACKED.includes(file)) || /^(packages\/vibestack\/|packages\/studio\/|selftest\/|examples\/order\/|\.agents\/skills\/)/.test(file));
    assert.deepEqual({
      docs: missed(docs, () => true),
      examples: missed(examples, (file) => ![toolSource, docsSource, toolMetadata].includes(file) && /^(examples\/|packages\/vibestack\/(?!src\/(testing|stories|design)\/test\/))/.test(file)),
      shards: [shardA, shardB].flatMap((hashed) => missed(hashed, shardInput)),
      packed: missed(packed, (file) => file === ".gitignore" || toolInput(file) || PACKED.includes(file) || /^(template\/|packages\/create-vibestack\/)/.test(file)),
      unstagedAppFiles: [...packed].filter((file) => file.startsWith("apps/") && !PACKED.includes(file)),
      readmeInFixtures: [shardA, shardB].some((hashed) => hashed.has("README.md")),
      irrelevantInFixtures: [shardA, shardB].flatMap((hashed) => [...hashed].filter((file) => /^(packages\/studio\/|\.agents\/|AGENTS\.md$|SPEC\.md$|LICENSE$)/.test(file))),
      workspaceInFixtures: [shardA, shardB].flatMap((hashed) => [...hashed].filter(workspace)),
      examplesInTools: tools.flatMap((hashed) => [...hashed]).filter((file) => /^examples\/(?!order\/)/.test(file)),
      selftestInGlobal: global.filter((file) => /^(selftest\/|packages\/vibestack\/src\/remote-cache\.ts$)|\/test\//.test(file)),
      independentSourcesInTools: tools.flatMap((hashed) => [docsSource, examplesSource].filter((file) => hashed.has(file))),
      independentSourcesInExamples: [toolSource, docsSource, toolMetadata].filter((file) => examples.has(file)),
    }, { docs: [], examples: [], shards: [], packed: [], unstagedAppFiles: [], readmeInFixtures: false, irrelevantInFixtures: [], workspaceInFixtures: [], examplesInTools: [], selftestInGlobal: [], independentSourcesInTools: [], independentSourcesInExamples: [] });
    assert.deepEqual([shards, listed("selftest").sort(), listed("verify").filter((task) => task.includes("selftest")).sort()],
      [["selftest:tools:a", "selftest:tools:b", "selftest:tools:rest"], selftests.map((task) => `//#${task}`), selftests.map((task) => `//#${task}`)], "pnpm selftest and pnpm verify run every selftest task");
    const each = "the tools each check catches its own kind of mistake";
    const inShards = Object.fromEntries(Object.entries(toolShards).map(([id, shard]) => [`${each} ${shard}`, `selftest:tools:${id}`]));
    const toolText = read(toolSource);
    const registered = toolText.split(/^function /m)
      .filter((block) => /^eachCheck[AB]?\(\)/.test(block))
      .flatMap((block) => [...block.matchAll(/^  test\("([^"]+)"/gm)].map(([, title]) => title));
    assert.deepEqual(registered.filter((title, index) => registered.indexOf(title) !== index), [], "each check fixture is registered once");
    const titles = (source: string) => [...source.matchAll(/^(?:if \(import\.meta\.main\) )?(?:describe|test)\("([^"]+)"/gm)].map(([, title]) => title);
    const toolTitles = [...titles(toolText), ...Object.keys(inShards), "a new test", "the tools a new suite",
      "the tools the command line and what a failed proof leaves to start from a new test", `${each} a new test`];
    const docsTitle = "the documents name what exists";
    const examplesTitle = "the standalone examples";
    assert.deepEqual(titles(read(docsSource)), [docsTitle]);
    assert.deepEqual(titles(read(examplesSource)), [examplesTitle]);
    assert.ok(toolTitles.every((title) => title !== docsTitle && title !== examplesTitle));
    const selectors = selftests.map((task) => {
      const parsed = scripts[task].match(/^node --test --test-(name|skip)-pattern="([^"]+)" (\S+)$/);
      assert.ok(parsed, task);
      const [, kind, pattern, file] = parsed;
      return { task, kind, pattern: new RegExp(pattern), file };
    });
    const ranBy = (file: string, title: string) => selectors.filter((selector) =>
      selector.file === file && selector.pattern.test(`${title} `) === (selector.kind === "name")).map(({ task }) => task);
    assert.deepEqual(ranBy(docsSource, docsTitle), ["selftest:docs"]);
    assert.deepEqual(ranBy(examplesSource, examplesTitle), ["selftest:examples"]);
    assert.deepEqual(toolTitles.map((title) => [title, ranBy(toolSource, title)]),
      toolTitles.map((title) => [title, [inShards[title] ?? "selftest:tools:rest"]]));
    const jobs = [...read(".github/workflows/ci.yml").matchAll(/^ +tasks: (.+)$/gm)].flatMap(([, tasks]) => tasks.split(" "));
    assert.deepEqual(jobs.sort(), listed("verify").sort(), "CI's jobs run the tasks of pnpm verify between them, each once");
    const release = read(".github/workflows/release.yml");
    assert.match(release, /^ +- run: pnpm selftest --only --concurrency=1$/m);
    const releasePrerequisites = release.match(/^ +- run: pnpm all (.+) --concurrency=1$/m)?.[1].split(" ").sort();
    assert.match(scripts.prepare, /^node packages\/vibestack\/src\/spec\.ts gen --install --skip-gen-on-pack vibestack#build(?: |$)/);
    assert.deepEqual(["vibestack#build", "vibestack-studio#build", "create-vibestack#build", ...releasePrerequisites ?? []].sort(), JSON.parse(read("turbo.json")).tasks["//#selftest:tools:rest"].dependsOn.toSorted(), "build and the release tasks materialize every prerequisite before using the isolated CI shard cache");
    const fuzz = read(".github/workflows/fuzz.yml");
    const nightly = fuzz.match(/^  vibestack-nightly-check:\n((?: {4}.*\n|\n)*)/m)?.[1] ?? "";
    assert.match(nightly, /^ +- run: pnpm all check --continue -- --nightly$/m);
    assert.deepEqual(fuzz.match(/^ +shard: \[(.+)\]$/m)?.[1].split(", "), shards.map((task) => task.split(":")[2]), "the nightly run names every shard");
    const turboTasks = JSON.parse(read("turbo.json")).tasks;
    const shardADeps: string[] = turboTasks["//#selftest:tools:a"].dependsOn.toSorted();
    const shardBDeps: string[] = turboTasks["//#selftest:tools:b"].dependsOn.toSorted();
    const restDeps: string[] = turboTasks["//#selftest:tools:rest"].dependsOn.toSorted();
    assert.deepEqual(shardADeps, shardBDeps, "fixture shards wait for the same tool prerequisites");
    assert.deepEqual(shardADeps, ["vibestack#build", "vibestack#test"], "fixture shards only wait for vibestack build and test");
    assert.ok(shardADeps.every((dep) => restDeps.includes(dep)), "rest waits for every prerequisite the fixture shards wait for");
    assert.deepEqual(fs.readdirSync(path.join(project, ".github/workflows")).filter((flow) => /\bdevelop\b/.test(read(`.github/workflows/${flow}`).replace(/^ +branches: \[[\w, ]+\]$/gm, ""))), [], "develop is named only where a workflow lists the branches that trigger it");
  });

  test("the site deploys when a repository file it renders changes", () => {
    const sources: string[] = JSON.parse(read("turbo.json")).tasks["@repo/site#repository"].inputs.map((input: string) => input.replace("$TURBO_ROOT$/", ""));
    const on = parseDocument(read(".github/workflows/deploy-site.yml")).toJS().on;
    assert.deepEqual(["push", "pull_request"].map((event) => sources.filter((source) => !on[event].paths.includes(source))), [[], []]);
  });

  test("merged PR verification retires on every CI target branch", () => {
    const ci = parseDocument(read(".github/workflows/ci.yml"));
    const retirement = parseDocument(read(".github/workflows/retire-merged-pr.yml"));
    const ciBranches = ci.getIn(["on", "pull_request", "branches"]);
    const retirementBranches = retirement.getIn(["on", "pull_request_target", "branches"]);
    const retirementEvents = retirement.getIn(["on", "pull_request_target", "types"]);
    assert.ok(isSeq(ciBranches) && ciBranches.items.length > 0, "CI declares its pull request branches");
    assert.ok(isSeq(retirementBranches), "retirement declares its pull request branches");
    assert.ok(isSeq(retirementEvents), "retirement declares its pull request events");
    assert.deepEqual(retirementEvents.toJSON(), ["closed"]);
    assert.deepEqual(new Set(retirementBranches.toJSON()), new Set(ciBranches.toJSON()), "retirement and CI cover the same PR branches");
  });

  test("tasks wait for the root's gen where needed; selftest edits keep the CLI build cached, and Studio only reacts to its inputs", async (context) => {
    const scripts = { build: "true", typecheck: "true", test: 'node -p "process.env.QUINT_HOME"', "test:browser": "true" };
    const turbo = bin("turbo", project);
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "spec-docs-selftest-")));
    context.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, "template/spec/kit"), { recursive: true });
    fs.mkdirSync(path.join(root, "template/packages/kit"), { recursive: true });
    fs.writeFileSync(path.join(root, "template/spec/kit/index.md"), "# Kit\n");
    fs.writeFileSync(path.join(root, "template/packages/kit/package.json"), JSON.stringify({ name: "@repo/kit", scripts }));
    const initialized = await exec("git", ["init", "-q"], root);
    assert.equal(initialized.status, 0, initialized.stderr);
    for (const { mode, object, file } of await trackedEntries()) {
      const destination = path.join(root, file);
      if (mode === "160000") {
        fs.mkdirSync(destination, { recursive: true });
        const indexed = await exec("git", ["update-index", "--add", "--cacheinfo", mode, object, file], root);
        assert.equal(indexed.status, 0, indexed.stderr);
      } else if (fs.lstatSync(path.join(project, file), { throwIfNoEntry: false })) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.cpSync(path.join(project, file), destination, { verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
      }
    }
    const patch = "patches/fixture.patch";
    fs.mkdirSync(path.join(root, "patches"), { recursive: true });
    fs.writeFileSync(path.join(root, patch), "a workspace dependency patch\n");
    const staged = await exec("git", ["add", "-A"], root);
    assert.equal(staged.status, 0, staged.stderr);
    const evaluatorHome = path.join(root, "custom quint home");
    const planIn = async (dir: string) => {
      const dry = await exec(turbo, ["run", "build", "typecheck", "test", "test:browser", "vibestack-studio#dev", "//#lint:js", "//#lint:css", "//#analyze", "//#selftest:tools:a", "//#selftest:tools:b", "//#selftest:tools:rest", "//#selftest:docs", "//#selftest:examples", "--dry=json", "--cache=local:w"], dir, { ...process.env, TURBO_TELEMETRY_DISABLED: "1" });
      assert.equal(dry.status, 0, dry.stderr);
      const tasks: { taskId: string; hash: string; command: string; dependencies: string[]; inputs: Record<string, string> }[] = JSON.parse(dry.stdout).tasks;
      return new Map(tasks.map((task) => [task.taskId, task]));
    };
    const cloneRoot = () => {
      const copy = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "spec-docs-clone-")));
      context.after(() => fs.rmSync(copy, { recursive: true, force: true }));
      fs.cpSync(root, copy, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
      return copy;
    };
    const [child, tasks, baseExampleKeys] = await Promise.all([
      exec(turbo, ["run", "@repo/kit#test", "--only", "--env-mode=strict", "--cache=local:rw", "--output-logs=full"], root,
        { ...process.env, QUINT_HOME: evaluatorHome, TURBO_TELEMETRY_DISABLED: "1" }),
      planIn(root),
      exampleCheckKeys(root, turbo),
    ]);
    assert.equal(child.status, 0, child.stderr);
    assert.ok(child.stdout.includes(evaluatorHome), child.stdout);
    const reach = (id: string, seen = new Set<string>()): Set<string> => {
      for (const dependency of tasks.get(id)!.dependencies) if (!seen.has(dependency)) reach(dependency, seen.add(dependency));
      return seen;
    };
    const real = [...tasks.values()].filter((task) => task.command !== "<NONEXISTENT>" && !task.taskId.endsWith("#gen")).map((task) => task.taskId);
    const makeRunner = (dir: string) => {
      let previousPlan = tasks;
      let previousExampleKeys = baseExampleKeys;
      return {
        append: (file: string, text = "\nMore words.\n") => () => fs.appendFileSync(path.join(dir, file), text),
        changedBy: async (edit: () => void | Promise<void>) => {
          const before = previousPlan;
          await edit();
          previousPlan = await planIn(dir);
          return [...previousPlan].filter(([id, task]) => before.get(id)?.hash !== task.hash).map(([id]) => id).sort();
        },
        examplesChangedBy: async (edit: () => void) => {
          const before = previousExampleKeys;
          edit();
          previousExampleKeys = await exampleCheckKeys(dir, turbo);
          return [...previousExampleKeys].filter(([name, key]) => before.get(name) !== key).map(([name]) => name).sort();
        },
      };
    };
    const studio = (ids: string[]) => ids.filter((id) => /^(vibestack-studio#(?!check)|@repo\/(ui#(build|typecheck)|design-system#build)|\/\/#lint:css)/.test(id));
    const selftests = (ids: string[]) => ids.filter((id) => /^(?:\/\/#selftest:|vibestack#(?:build|test)$)/.test(id));
    const vibeDeclared = ["packages", "apps", "template/packages", "template/apps"].flatMap(within)
      .filter((dir) => fs.existsSync(path.join(root, dir, "tsconfig.json")) && read(`${dir}/tsconfig.json`, root).includes(".vibe/declarations"))
      .map((dir) => `${JSON.parse(read(`${dir}/package.json`, root)).name}#typecheck`);
    const [clone1, clone2, clone3] = [cloneRoot(), cloneRoot(), cloneRoot()];
    const r0 = makeRunner(root);
    const r1 = makeRunner(clone1);
    const r2 = makeRunner(clone2);
    const r3 = makeRunner(clone3);
    const order = path.join(EXAMPLES, "order");
    const [
      [patchChanged, prose, selftest, fixture],
      [frameworkTest, docsOnly, examplesOnly, readme],
      [independentOwnerChanged, leftovers, exTool, exDocs],
      [exOrderVibe, exOrderLock, exRunTs, exExamplesSrc],
    ] = await Promise.all([
      (async () => [
        await r0.changedBy(r0.append(patch)),
        await r0.changedBy(r0.append("template/spec/kit/index.md")),
        await r0.changedBy(r0.append(toolSource, "\n")),
        await r0.changedBy(r0.append("vibestack/fixtures/door.md")),
      ] as const)(),
      (async () => [
        await r1.changedBy(r1.append("vibestack/design/test/design.test.ts", "\n")),
        await r1.changedBy(r1.append(docsSource, "\n")),
        await r1.changedBy(r1.append(examplesSource, "\n")),
        await r1.changedBy(r1.append("README.md")),
      ] as const)(),
      (async () => [
        await r2.changedBy(() => {
          fs.mkdirSync(path.join(clone2, "template/packages/kit/spec"));
          fs.writeFileSync(path.join(clone2, "template/packages/kit/spec/index.md"), "# Standalone kit\n");
        }),
        await r2.changedBy(async () => {
          for (const dir of ["", "template/packages/ui/", "vibestack/fixtures/"]) fs.writeFileSync(path.join(clone2, `${dir}.DS_Store`), "\0");
          fs.mkdirSync(path.join(clone2, "template/packages/ui/.cache/vitest/attachments"), { recursive: true });
          fs.writeFileSync(path.join(clone2, "template/packages/ui/.cache/vitest/attachments/failed.png"), "\0");
          assert.equal((await exec("git", ["add", "-A"], clone2)).status, 0);
        }),
        await r2.examplesChangedBy(r2.append(toolSource, "\n")),
        await r2.examplesChangedBy(r2.append(docsSource, "\n")),
      ] as const)(),
      (async () => [
        await r3.examplesChangedBy(r3.append(path.join(order, "src/app.vibe"), "\n")),
        await r3.examplesChangedBy(r3.append(path.join(order, "pnpm-lock.yaml"), "\n")),
        await r3.examplesChangedBy(r3.append("vibestack/run.ts", "\n")),
        await r3.examplesChangedBy(r3.append(examplesSource, "\n")),
      ] as const)(),
    ]);
    assert.ok(patchChanged.includes("//#selftest:tools:rest"));
    assert.deepEqual(selftests(docsOnly), ["//#selftest:docs"]);
    assert.deepEqual(selftests(examplesOnly), ["//#selftest:docs", "//#selftest:examples"]);
    const exampleChanges = [exTool, exDocs, exOrderVibe, exOrderLock, exRunTs, exExamplesSrc];
    const exampleNames = fs.readdirSync(path.join(root, EXAMPLES)).sort();
    assert.deepEqual(exampleChanges, [[], [], ["order"], ["order"], exampleNames, exampleNames]);
    assert.deepEqual({
      notWaiting: real.filter((id) => !reach(id).has("//#gen")).sort(),
      analyzeWaitsFor: tasks.get("//#analyze")!.dependencies.toSorted(),
      lintWaitsFor: vibeDeclared.filter((id) => tasks.get("//#lint:js")!.dependencies.includes(id)),
      devWaitsFor: tasks.get("vibestack-studio#dev")!.dependencies.toSorted(),
      prose: [studio(prose), prose.includes("@repo/kit#test"), prose.includes("//#analyze")],
      readme: [selftests(readme), readme.includes("//#analyze"), readme.filter((id) => id.startsWith("@repo/site#"))],
      selftest: [studio(selftest), selftest.includes("vibestack#build"), ["a", "b", "rest"].every((shard) => selftest.includes(`//#selftest:tools:${shard}`))],
      fixture: { studio: studio(fixture), build: fixture.includes("vibestack#build"), selftest: fixture.includes("//#selftest:tools:a") },
      frameworkTest: { build: frameworkTest.includes("vibestack#build"), test: frameworkTest.includes("vibestack#test") },
      independentOwner: independentOwnerChanged.includes("//#gen"),
      leftovers,
    }, {
      notWaiting: [
        "//#lint:css", "//#selftest:docs", "//#selftest:examples", "//#selftest:tools:a", "//#selftest:tools:b", "//#selftest:tools:rest",
        "@repo/cli#test", "@repo/cli#typecheck", "@repo/design-system#build", "@repo/site#build", "@repo/site#test", "@repo/site#typecheck", "@repo/ui#typecheck",
        "create-vibestack#build", "create-vibestack#test", "create-vibestack#typecheck",
        "vibestack#build", "vibestack#test", "vibestack#typecheck",
        "vibestack-studio#build", "vibestack-studio#dev", "vibestack-studio#test", "vibestack-studio#typecheck",
      ],
      analyzeWaitsFor: ["//#gen", "@repo/design-system#build", "@repo/ui#gen", "vibestack#build", "vibestack-studio#gen"],
      lintWaitsFor: vibeDeclared, devWaitsFor: tasks.get("vibestack-studio#build")!.dependencies.toSorted(), prose: [[], true, true], readme: [["//#selftest:docs", "//#selftest:tools:rest"], false, ["@repo/site#build", "@repo/site#repository", "@repo/site#test"]], selftest: [[], false, true],
      fixture: { studio: ["vibestack-studio#test"], build: false, selftest: true },
      frameworkTest: { build: false, test: true },
      independentOwner: true, leftovers: [],
    }, "the owners' tasks, @repo/kit's among them, wait for the root's gen, and install's vibestack#build does not, so `gen --if-valid` after it keeps a half-edited spec from failing install");

    await context.test("prior proof exclusions cannot preserve stale generation and build keys", () => verifyGenerationInputs(root));
  });
});

async function verifyGenerationInputs(root: string) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "spec-gen-inputs-")));
  const tempDirs = [base];
  try {
    for (const file of [".nvmrc", "tsconfig.base.json"]) fs.cpSync(path.join(root, file), path.join(base, file));
    fs.cpSync(path.join(root, "template/package.json"), path.join(base, "package.json"));
    fs.cpSync(path.join(root, "template/pnpm-workspace.yaml"), path.join(base, "pnpm-workspace.yaml"));
    fs.cpSync(path.join(root, "template/turbo.json"), path.join(base, "turbo.json"));
    fs.mkdirSync(path.join(base, "spec/kit"), { recursive: true });
    fs.mkdirSync(path.join(base, "packages/kit"), { recursive: true });
    fs.mkdirSync(path.join(base, "apps/app"), { recursive: true });
    fs.mkdirSync(path.join(base, "packages/ui"), { recursive: true });
    fs.writeFileSync(path.join(base, "spec/kit/index.md"), "# Kit\n");
    fs.writeFileSync(path.join(base, "spec/kit/index.proof.dfy"), "lemma One() {}\n");
    fs.writeFileSync(path.join(base, "packages/kit/package.json"), JSON.stringify({ name: "@repo/kit", scripts: { build: "true", typecheck: "true", test: "true" } }));
    fs.writeFileSync(path.join(base, "apps/app/package.json"), JSON.stringify({ name: "@repo/app", scripts: { build: "true" } }));
    fs.writeFileSync(path.join(base, "packages/ui/package.json"), JSON.stringify({ name: "@repo/ui", scripts: { build: "true" } }));
    fs.cpSync(path.join(root, "vibestack"), path.join(base, "vibestack"), { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
    fs.symlinkSync(path.join(project, "node_modules"), path.join(base, "node_modules"), "dir");
    await exec("git", ["init", "-q"], base);
    await exec("git", ["add", "-A"], base);

    const cloneConsumer = () => {
      const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "spec-gen-inputs-case-")));
      tempDirs.push(dir);
      fs.cpSync(base, dir, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
      return dir;
    };
    const generationPlan = async (consumer: string, options: string[] = [], env: NodeJS.ProcessEnv = {}) => {
      const dry = await exec(process.execPath, [path.join(consumer, "vibestack/spec.ts"), "tasks", "//#gen", "@repo/kit#build", "//#lint:css", "--dry=json", "--cache=local:w", ...options], consumer, {
        ...process.env, TURBO_TOKEN: "", TURBO_ROOT_TURBO_JSON: undefined, GITHUB_ACTIONS: "true", GITHUB_JOB: "verify", GITHUB_WORKSPACE: consumer,
        GITHUB_REPOSITORY: "lalalune/vibestack", GITHUB_WORKFLOW_REF: "lalalune/vibestack/.github/workflows/ci.yml@refs/heads/main", ...env,
      });
      assert.equal(dry.status, 0, dry.stderr);
      const tasks: { taskId: string; hash: string; resolvedTaskDefinition: { cache: boolean; env: string[] } }[] = JSON.parse(dry.stdout).tasks;
      const generation = tasks.find(({ taskId }) => taskId === "//#gen");
      const build = tasks.find(({ taskId }) => taskId === "@repo/kit#build");
      const css = tasks.find(({ taskId }) => taskId === "//#lint:css");
      assert.ok(generation && build && css);
      assert.ok(build.resolvedTaskDefinition.cache);
      return { gen: generation.hash, build: build.hash, cssEnv: css.resolvedTaskDefinition.env };
    };
    const changed = (before: { gen: string; build: string }, after: { gen: string; build: string }, file: string) => {
      assert.notEqual(after.gen, before.gen, `generation key for ${file}`);
      assert.notEqual(after.build, before.build, `dependent build key for ${file}`);
    };
    const prior = "prior turbo.jsonc";
    const selected = ["--root-turbo-json", prior];
    const customEnv = ["PRIOR_PROOF_TEST"];
    const writePriorConfig = (consumer: string, extraInputs: string[]) => {
      const config = JSON.parse(read("turbo.json", consumer));
      config.tasks["//#gen"].inputs.push(...extraInputs);
      config.tasks["//#lint:css"].env = customEnv;
      fs.writeFileSync(path.join(consumer, prior), JSON.stringify(config).replace(/^{/, "{\n// The project selects this config.\n"));
    };

    const jobs: (() => Promise<void>)[] = [
      async () => {
        const consumer = cloneConsumer();
        const canonical = await generationPlan(consumer);
        fs.appendFileSync(path.join(consumer, "spec/kit/index.proof.dfy"), "lemma Two() {}\n");
        assert.deepEqual(await generationPlan(consumer), canonical);
        fs.appendFileSync(path.join(consumer, "spec/kit/index.md"), "\nThis is still the kit.\n");
        changed(canonical, await generationPlan(consumer), "spec/kit/index.md");
      },
      async () => {
        const consumer = cloneConsumer();
        writePriorConfig(consumer, ["!spec/**/*.proof.dfy"]);
        const rootOnly = await generationPlan(consumer, selected);
        assert.deepEqual(rootOnly.cssEnv, customEnv);
        fs.appendFileSync(path.join(consumer, "spec/kit/index.proof.dfy"), "lemma Three() {}\n");
        assert.deepEqual(await generationPlan(consumer, selected), rootOnly);
        const standalone = path.join(consumer, "packages/kit/spec");
        fs.mkdirSync(standalone);
        changed(rootOnly, await generationPlan(consumer, selected), "empty packages/kit/spec with only the root proof exclusion");
        fs.rmdirSync(standalone);
        assert.deepEqual(await generationPlan(consumer, selected), rootOnly);
      },
      ...(["spec/kit", "apps/app/spec", "packages/ui/spec"] as const).map((area) => async () => {
        const consumer = cloneConsumer();
        writePriorConfig(consumer, ["!spec/**/*.proof.dfy", "!apps/*/spec/**/*.proof.dfy", "!packages/*/spec/**/*.proof.dfy"]);
        const attached = await generationPlan(consumer, selected);
        const file = `${area}/old.proof.dfy/model.md`;
        fs.mkdirSync(path.dirname(path.join(consumer, file)), { recursive: true });
        fs.writeFileSync(path.join(consumer, file), "# Hidden model\n");
        const before = await generationPlan(consumer, selected);
        changed(attached, before, file);
        fs.appendFileSync(path.join(consumer, file), "\nA second version of this model.\n");
        const after = await generationPlan(consumer, selected);
        changed(before, after, file);
        assert.deepEqual(after.cssEnv, customEnv);
        if (area === "spec/kit") {
          const [eqFlag, envVar, cwdFlag] = await Promise.all([
            generationPlan(consumer, [`--root-turbo-json=${prior}`]),
            generationPlan(consumer, [], { TURBO_ROOT_TURBO_JSON: prior }),
            generationPlan(consumer, [...selected, "--cwd=packages/kit"]),
          ]);
          assert.deepEqual(eqFlag, after);
          assert.deepEqual(envVar, after);
          assert.deepEqual(cwdFlag, after);
        }
      }),
      ...([{ pregen: "node -e 0" }, { gen: "node custom-generator.mjs" }] as const).map((override) => async () => {
        const consumer = cloneConsumer();
        writePriorConfig(consumer, ["!spec/**/*.proof.dfy", "!apps/*/spec/**/*.proof.dfy", "!packages/*/spec/**/*.proof.dfy"]);
        const manifest = JSON.parse(read("package.json", consumer));
        fs.writeFileSync(path.join(consumer, "package.json"), JSON.stringify({ ...manifest, scripts: { ...manifest.scripts, ...override } }));
        const attached = await generationPlan(consumer, selected);
        fs.mkdirSync(path.join(consumer, "packages/kit/spec"));
        changed(attached, await generationPlan(consumer, selected), "a generation task with a project-defined command or hook");
      }),
    ];
    await runPool(4, jobs);
  } finally {
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  }
}
