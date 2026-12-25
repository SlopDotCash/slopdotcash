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

describe("shellWrites model-conversion", () => {
  it("counts the file a model conversion or compilation tool writes, and only that file", () => {
    expect(shellWrites("tf2onnx convert --saved-model model --output gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("optimum-cli export onnx --model model gen/onnx", "/repo")).toEqual(["/repo/gen/onnx"]);
    expect(shellWrites("torch-model-archiver --model-name model --serialized-file model.pt --export-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("trtexec --onnx=model.onnx --saveEngine=gen/model.engine", "/repo")).toEqual(["/repo/gen/model.engine"]);
    expect(shellWrites("tflite_convert --saved_model_dir=model --output_file=gen/model.tflite", "/repo")).toEqual(["/repo/gen/model.tflite"]);
    expect(shellWrites("onnxsim model.onnx gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("polygraphy convert model.onnx --convert-to trt -o gen/model.engine", "/repo")).toEqual(["/repo/gen/model.engine"]);
    expect(shellWrites("mlc_llm convert_weight model -o gen/weights", "/repo")).toEqual(["/repo/gen/weights"]);
    expect(shellWrites("llama-quantize model.gguf gen/model-q4.gguf Q4_K_M", "/repo")).toEqual(["/repo/gen/model-q4.gguf"]);
    expect(shellWrites("convert_hf_to_gguf.py model --outfile gen/model.gguf", "/repo")).toEqual(["/repo/gen/model.gguf"]);
    expect(shellWrites("onnx2ncnn model.onnx gen/model.param gen/model.bin", "/repo")).toEqual(["/repo/gen/model.param", "/repo/gen/model.bin"]);
    expect(shellWrites("MNNConvert -f ONNX --modelFile model.onnx --MNNModel gen/model.mnn", "/repo")).toEqual(["/repo/gen/model.mnn"]);
    expect(shellWrites("tvmc compile model.onnx --output gen/model.tar", "/repo")).toEqual(["/repo/gen/model.tar"]);
    expect(shellWrites("iree-compile model.mlir -o gen/model.vmfb", "/repo")).toEqual(["/repo/gen/model.vmfb"]);
    expect(shellWrites("onnx-mlir model.onnx -o gen/model", "/repo")).toEqual(["/repo/gen/model"]);
    expect(shellWrites("mo --input_model model.xml --output_dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && onnxsim ../model.onnx model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("onnxsim model.onnx", "/repo")).toEqual([]);
    expect(shellWrites("trtexec --onnx=model.onnx", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --output -", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --output /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --output https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --output $OUT", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
