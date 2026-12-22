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

describe("shellWrites LLM evaluation, benchmark and red-team tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a LLM evaluation, benchmark or red-team tool writes, and nothing for query, list, show, help, version or neighbouring-family runs", () => {
    expect(shellWrites("promptfoo eval -c promptfooconfig.yaml -o gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("promptfoo eval --output gen/report.html --no-cache", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("npx promptfoo eval -o gen/results.csv", "/repo")).toEqual(["/repo/gen/results.csv"]);
    expect(shellWrites("promptfoo redteam generate -o gen/redteam.yaml", "/repo")).toEqual(["/repo/gen/redteam.yaml"]);
    expect(shellWrites("promptfoo eval", "/repo")).toEqual([]);
    expect(shellWrites("promptfoo view", "/repo")).toEqual([]);
    expect(shellWrites("promptfoo init", "/repo")).toEqual([]);
    expect(shellWrites("promptfoo eval -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("lm-eval --model hf --model_args pretrained=model --tasks arc_easy --output_path gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("lm_eval -m hf -t mmlu -o gen/results.json --log_samples", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("lm_eval --model hf --tasks mmlu --use_cache gen/cache.db", "/repo")).toEqual(["/repo/gen/cache.db"]);
    expect(shellWrites("python3 -m lm_eval --model hf --tasks mmlu --output_path=gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("lm-eval --tasks list", "/repo")).toEqual([]);
    expect(shellWrites("lm_eval --model hf --tasks mmlu", "/repo")).toEqual([]);
    expect(shellWrites("lmms-eval --model llava --tasks mme --output_path gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("lmms_eval --model openai --model_args model_version=gpt-4o --tasks mmmu_val --log_samples --output_path=gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("lmms-eval --tasks list", "/repo")).toEqual([]);
    expect(shellWrites("inspect eval task.py --model openai/gpt-4o --log-dir gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("inspect eval-set tasks --log-dir=gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("inspect log convert logs_old --to eval --output-dir gen/logs_new", "/repo")).toEqual(["/repo/gen/logs_new"]);
    expect(shellWrites("inspect eval task.py --model openai/gpt-4o", "/repo")).toEqual([]);
    expect(shellWrites("inspect view --log-dir gen/logs", "/repo")).toEqual([]);
    expect(shellWrites("inspect log list --log-dir gen/logs", "/repo")).toEqual([]);
    expect(shellWrites("inspect container", "/repo")).toEqual([]);
    expect(shellWrites("lighteval accelerate --model_args pretrained=model --tasks task --output_dir gen/evals", "/repo")).toEqual(["/repo/gen/evals"]);
    expect(shellWrites("lighteval eval --model model --tasks gpqa:diamond --output-dir gen/evals", "/repo")).toEqual(["/repo/gen/evals"]);
    expect(shellWrites("lighteval vllm --model_args pretrained=model --tasks task --output_dir=gen/evals", "/repo")).toEqual(["/repo/gen/evals"]);
    expect(shellWrites("lighteval accelerate --model_args pretrained=model --tasks task", "/repo")).toEqual([]);
    expect(shellWrites("oaieval gpt-4o test-match --record_path gen/evallog.jsonl", "/repo")).toEqual(["/repo/gen/evallog.jsonl"]);
    expect(shellWrites("oaieval gpt-4o test-match --log_to_file gen/eval.log", "/repo")).toEqual(["/repo/gen/eval.log"]);
    expect(shellWrites("oaieval gpt-4o test-match", "/repo")).toEqual([]);
    expect(shellWrites("garak --target_type openai --target_name gpt-4o --probes dan --report_prefix gen/report", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("python3 -m garak --target_type test --spec probes.dan --report_prefix=gen/report", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("garak --target_type openai --probes dan", "/repo")).toEqual([]);
    expect(shellWrites("garak --report gen/report.jsonl", "/repo")).toEqual([]);
    expect(shellWrites("textattack augment --input-csv examples.csv --output-csv gen/augmented.csv --input-column text --recipe eda", "/repo")).toEqual(["/repo/gen/augmented.csv"]);
    expect(shellWrites("textattack attack --recipe textfooler --model bert-base-uncased-mr --num-examples 100 --log-to-csv gen/attack.csv", "/repo")).toEqual(["/repo/gen/attack.csv"]);
    expect(shellWrites("textattack attack --recipe textfooler --model bert-base-uncased-mr", "/repo")).toEqual([]);
    expect(shellWrites("textattack list attack-recipes", "/repo")).toEqual([]);
    expect(shellWrites("comet-score -s src.txt -t hyp.txt -r ref.txt --model Unbabel/XCOMET-XL --to_json gen/scores.json", "/repo")).toEqual(["/repo/gen/scores.json"]);
    expect(shellWrites("comet-score -s src.txt -t hyp.txt -r ref.txt", "/repo")).toEqual([]);
    expect(shellWrites("comet-mbr -s src.txt -t samples.txt -o gen/best.txt --num_sample 100", "/repo")).toEqual(["/repo/gen/best.txt"]);
    expect(shellWrites("comet-mbr -s src.txt -t samples.txt", "/repo")).toEqual([]);
    expect(shellWrites("mteb evaluate -m sentence-transformers/all-MiniLM-L6-v2 -t Banking77Classification --output-folder gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("mteb run -t NFCorpus -m all-MiniLM-L6-v2 --output_folder=gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("mteb available_tasks", "/repo")).toEqual([]);
    expect(shellWrites("evalscope eval --model model --datasets gsm8k --limit 10 --work-dir gen/outputs --no-timestamp", "/repo")).toEqual(["/repo/gen/outputs"]);
    expect(shellWrites("evalscope eval --model model --datasets gsm8k", "/repo")).toEqual([]);
    expect(shellWrites("bfcl generate --model model --test-category simple --result-dir gen/result", "/repo")).toEqual(["/repo/gen/result"]);
    expect(shellWrites("bfcl evaluate --model model --test-category simple --result-dir gen/result --score-dir gen/score", "/repo")).toEqual(["/repo/gen/score"]);
    expect(shellWrites("bfcl evaluate --model model --test-category simple", "/repo")).toEqual([]);
    expect(shellWrites("opencompass config.py --work-dir gen/outputs", "/repo")).toEqual(["/repo/gen/outputs"]);
    expect(shellWrites("opencompass config.py", "/repo")).toEqual([]);
    expect(shellWrites("nemoguardrails eval run -o gen/output.json", "/repo")).toEqual(["/repo/gen/output.json"]);
    expect(shellWrites("nemoguardrails eval fact-checking --output-dir gen/eval_outputs", "/repo")).toEqual(["/repo/gen/eval_outputs"]);
    expect(shellWrites("nemoguardrails chat --config config", "/repo")).toEqual([]);
    expect(shellWrites("nemoguardrails server --config configs", "/repo")).toEqual([]);
    expect(shellWrites("tb run --agent terminus --model anthropic/claude-3-7 --dataset-name terminal-bench-core --output-path gen/runs", "/repo")).toEqual(["/repo/gen/runs"]);
    expect(shellWrites("terminal-bench runs create --agent terminus --output-path=gen/runs --run-id run1", "/repo")).toEqual(["/repo/gen/runs"]);
    expect(shellWrites("tb run --agent terminus --model anthropic/claude-3-7", "/repo")).toEqual([]);
    expect(shellWrites("tb datasets list", "/repo")).toEqual([]);
    expect(shellWrites("harbor run -d terminal-bench@2.0 -m model -a agent --jobs-dir gen/jobs", "/repo")).toEqual(["/repo/gen/jobs"]);
    expect(shellWrites("harbor run -d terminal-bench@2.0 -m model -a agent", "/repo")).toEqual([]);
    expect(shellWrites("python3 -m swebench.harness.run_evaluation --dataset_name princeton-nlp/SWE-bench_Lite --predictions_path preds.jsonl --max_workers 4 --report_dir gen/logs --run_id run1", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("python3 -m swebench.harness.run_evaluation --predictions_path gold --run_id validate-gold", "/repo")).toEqual([]);
    expect(shellWrites("timeout 600 promptfoo eval -o gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("uv run inspect eval task.py --log-dir gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("promptfoo eval -o gen/results.json > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/results.json"]);
    expect(shellWrites("lm_eval --model hf --tasks mmlu -o gen/results.json | tee gen/log.txt", "/repo")).toEqual(["/repo/gen/results.json","/repo/gen/log.txt"]);
    expect(shellWrites("garak --target_type test --report_prefix gen/report && echo done > gen/done.txt", "/repo")).toEqual(["/repo/gen/report","/repo/gen/done.txt"]);
    expect(shellWrites("ollama create model -f gen/Modelfile", "/repo")).toEqual([]);
    expect(shellWrites("wandb agent sweep-id", "/repo")).toEqual([]);
    expect(shellWrites("mlflow run . --experiment-name exp", "/repo")).toEqual([]);
    expect(shellWrites("deepeval test run test_chatbot.py", "/repo")).toEqual([]);
    expect(shellWrites("ragas evaluate dataset.json", "/repo")).toEqual([]);
    expect(shellWrites("sacrebleu -t wmt14 -l en-de hyp.txt", "/repo")).toEqual([]);
    expect(shellWrites("bert-score -r ref.txt -c cand.txt --lang en", "/repo")).toEqual([]);
    expect(shellWrites("evalplus.evaluate --dataset humaneval --samples samples.jsonl", "/repo")).toEqual([]);
    expect(shellWrites("docker inspect container", "/repo")).toEqual([]);
    expect(shellWrites("kubectl inspect pod", "/repo")).toEqual([]);
    expect(shellWrites("httrack https://example.com -O gen/mirror", "/repo")).toEqual([]);
    expect(shellWrites("drawio -x -f png -o gen/diagram.png diagram.drawio", "/repo")).toEqual([]);
    expect(shellWrites("postman collection run collection.json --reporter-junit-export gen/results.xml", "/repo")).toEqual([]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --format=png --output-file gen/scan.png", "/repo")).toEqual([]);
    expect(shellWrites("chef generate cookbook gen/cookbook", "/repo")).toEqual([]);
    expect(shellWrites("tmux save-buffer gen/buffer.txt", "/repo")).toEqual([]);
    expect(shellWrites("adb pull /sdcard/file gen/file", "/repo")).toEqual([]);
    expect(shellWrites("dbt run", "/repo")).toEqual([]);
    expect(shellWrites("pytest gen/test_case.py", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app gen/main.c", "/repo")).toEqual([]);
    expect(shellWrites("curl -o gen/file https://example.com/file", "/repo")).toEqual([]);
  });
});
