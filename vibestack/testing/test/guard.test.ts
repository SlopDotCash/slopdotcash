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

describe("shellWrites model conversion or compilation tools", () => {
  it("counts the file a model conversion or compilation tool writes", () => {
    expect(shellWrites("tensorflowjs_converter --input_format=tf_saved_model gen/saved_model gen/web_model", "/repo")).toEqual(["/repo/gen/web_model"]);
    expect(shellWrites("tensorflowjs_converter --input_format keras gen/model.h5 gen/tfjs_model", "/repo")).toEqual(["/repo/gen/tfjs_model"]);
    expect(shellWrites("tf2onnx --tflite gen/model.tflite --output gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("tf2onnx --saved-model gen/saved_model --output=gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("onnx2tf -i gen/model.onnx -o gen/tf_model", "/repo")).toEqual(["/repo/gen/tf_model"]);
    expect(shellWrites("tflite_convert --saved_model_dir gen/saved_model --output_file gen/model.tflite", "/repo")).toEqual(["/repo/gen/model.tflite"]);
    expect(shellWrites("trtexec --onnx=gen/model.onnx --saveEngine=gen/model.engine", "/repo")).toEqual(["/repo/gen/model.engine"]);
    expect(shellWrites("mo --input_model gen/model.onnx --output_dir gen/openvino", "/repo")).toEqual(["/repo/gen/openvino"]);
    expect(shellWrites("paddle2onnx --model_dir gen/model --save_file gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("onnx2ncnn gen/model.onnx gen/model.param gen/model.bin", "/repo")).toEqual(["/repo/gen/model.param", "/repo/gen/model.bin"]);
    expect(shellWrites("convert_hf_to_gguf.py gen/model --outfile gen/model.gguf", "/repo")).toEqual(["/repo/gen/model.gguf"]);
    expect(shellWrites("mlx_lm.convert --hf-path gen/model --mlx-path gen/mlx_model", "/repo")).toEqual(["/repo/gen/mlx_model"]);
    expect(shellWrites("optimum-cli export onnx --model gen/model gen/onnx_model --output gen/out", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("sudo tf2onnx --tflite gen/model.tflite --output gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("cd gen && tf2onnx --tflite model.tflite --output model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("tf2onnx --help", "/repo")).toEqual([]);
    expect(shellWrites("tensorflowjs_converter --input_format=keras gen/model.h5", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --tflite gen/model.tflite", "/repo")).toEqual([]);
    expect(shellWrites("trtexec --onnx=gen/model.onnx --benchmark", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --tflite gen/model.tflite --output -", "/repo")).toEqual([]);
    expect(shellWrites("tf2onnx --tflite gen/model.tflite --output $OUT/model.onnx", "/repo")).toEqual([]);
  });
});
