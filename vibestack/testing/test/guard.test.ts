import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("shellWrites LLM evaluation, benchmark or red-team tools", () => {
  it("counts the file a LLM evaluation, benchmark or red-team tool writes", () => {
    expect(shellWrites("promptfoo eval -c config.yaml -o gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("promptfoo eval --output gen/results.html", "/repo")).toEqual(["/repo/gen/results.html"]);
    expect(shellWrites("lm-eval --model hf --tasks arc_easy --output_path gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("inspect eval task.py --model openai/gpt-4o --log-dir gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("garak --model_type openai --model_name gpt-4o --probes dan --report_prefix gen/garak-run", "/repo")).toEqual(["/repo/gen/garak-run"]);
    expect(shellWrites("helm-run --run-entries mmlu:model=openai_gpt-4o --suite gen --output-path gen/helm-output", "/repo")).toEqual(["/repo/gen/helm-output"]);
    expect(shellWrites("tb run --dataset terminal-bench-core --agent oracle --output-path gen/runs", "/repo")).toEqual(["/repo/gen/runs"]);
    expect(shellWrites("sudo promptfoo eval -o gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("cd gen && promptfoo eval -o results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("promptfoo eval -c config.yaml", "/repo")).toEqual([]);
    expect(shellWrites("promptfoo view", "/repo")).toEqual([]);
    expect(shellWrites("inspect eval task.py", "/repo")).toEqual([]);
    expect(shellWrites("garak --list_probes", "/repo")).toEqual([]);
    expect(shellWrites("lm-eval --model hf --tasks arc_easy", "/repo")).toEqual([]);
    expect(shellWrites("helm-run --help", "/repo")).toEqual([]);
  });
});
