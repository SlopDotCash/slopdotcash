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

describe("shellWrites llm-eval", () => {
  it("counts the file a LLM evaluation, benchmark or red-team tool writes, and only that file", () => {
    expect(shellWrites("lm-eval --model hf --model_args pretrained=model --tasks arc_easy --output_path gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("lm_eval --model vllm --tasks gsm8k --output_path=gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("inspect eval task.py --model openai/gpt-4o --log-dir gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("promptfoo eval -o gen/report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("promptfoo eval --output gen/report.json", "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites("garak --model_type openai --model_name gpt-4o --probes dan --report_prefix gen/report", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("oaieval gpt-4o eval-name --record_path gen/record.jsonl", "/repo")).toEqual(["/repo/gen/record.jsonl"]);
    expect(shellWrites("lighteval accelerate model tasks --output-dir gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("helm-run --suite suite.conf --output-path gen/benchmark", "/repo")).toEqual(["/repo/gen/benchmark"]);
    expect(shellWrites("alpaca_eval evaluate --model_outputs outputs.json --output_path gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("cd gen && promptfoo eval -o report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("sudo lm-eval --model hf --tasks arc_easy --output_path gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("promptfoo eval", "/repo")).toEqual([]);
    expect(shellWrites("inspect list tasks", "/repo")).toEqual([]);
    expect(shellWrites("lm-eval --output_path -", "/repo")).toEqual([]);
    expect(shellWrites("lm-eval --output_path /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("lm-eval --output_path https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("lm-eval --output_path $OUT", "/repo")).toEqual([]);
    expect(shellWrites("lm-eval --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
