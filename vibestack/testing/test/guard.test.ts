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

describe("shellWrites model conversion and compilation tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a model conversion, compilation or export tool writes, and nothing for stdout, list, print, help or neighbouring-family runs", () => {
    expect(shellWrites("tensorflowjs_converter --input_format=tf_saved_model --output_node_names=Predictions gen/saved_model gen/web_model", "/repo")).toEqual(["/repo/gen/web_model"]);
    expect(shellWrites("tensorflowjs_converter --input_format keras gen/model.h5 gen/tfjs_model", "/repo")).toEqual(["/repo/gen/tfjs_model"]);
    expect(shellWrites("tensorflowjs_converter --input_format=keras gen/model.h5", "/repo")).toEqual([]);
    expect(shellWrites("python -m tf2onnx.convert --saved-model gen/saved_model --opset 18 --output gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("tf2onnx --tflite gen/model.tflite --output=gen/model.onnx", "/repo")).toEqual(["/repo/gen/model.onnx"]);
    expect(shellWrites("python -m tf2onnx.convert --saved-model gen/saved_model", "/repo")).toEqual([]);
    expect(shellWrites("onnx2tf -i gen/model.onnx -o gen/saved_model", "/repo")).toEqual(["/repo/gen/saved_model"]);
    expect(shellWrites("onnx2tf -i gen/model.onnx --output_folder_path gen/tf_model -osd", "/repo")).toEqual(["/repo/gen/tf_model"]);
    expect(shellWrites("onnx2tf -i gen/model.onnx", "/repo")).toEqual(["/repo/saved_model"]);
    expect(shellWrites("caffe2ncnn gen/deploy.prototxt gen/model.caffemodel gen/model.param gen/model.bin", "/repo")).toEqual(["/repo/gen/model.param","/repo/gen/model.bin"]);
    expect(shellWrites("mxnet2ncnn gen/model-symbol.json gen/model-0000.params gen/model.param gen/model.bin", "/repo")).toEqual(["/repo/gen/model.param","/repo/gen/model.bin"]);
    expect(shellWrites("darknet2ncnn gen/yolo.cfg gen/yolo.weights gen/yolo.param gen/yolo.bin", "/repo")).toEqual(["/repo/gen/yolo.param","/repo/gen/yolo.bin"]);
    expect(shellWrites("caffe2ncnn gen/deploy.prototxt gen/model.caffemodel", "/repo")).toEqual([]);
    expect(shellWrites("ncnn2table --param=gen/model.param --bin=gen/model.bin --images=gen/images --output=gen/model.table --mean=104,117,123 --norm=1,1,1 --size=224,224 --thread=2", "/repo")).toEqual(["/repo/gen/model.table"]);
    expect(shellWrites("ncnn2table -p gen/model.param -b gen/model.bin -i gen/images -o gen/model.table", "/repo")).toEqual(["/repo/gen/model.table"]);
    expect(shellWrites("ncnn2table --param=gen/model.param --bin=gen/model.bin --images=gen/images", "/repo")).toEqual([]);
    expect(shellWrites("ncnn2int8 gen/model.param gen/model.bin gen/model-int8.param gen/model-int8.bin gen/model.table", "/repo")).toEqual(["/repo/gen/model-int8.param","/repo/gen/model-int8.bin"]);
    expect(shellWrites("ncnn2int8 gen/model.param gen/model.bin gen/model-int8.param", "/repo")).toEqual([]);
    expect(shellWrites("pnnx resnet18.pt inputshape=[1,3,224,224]", "/repo")).toEqual(["/repo/resnet18.pnnx.param","/repo/resnet18.pnnx.bin","/repo/resnet18_pnnx.py","/repo/resnet18.pnnx.onnx","/repo/resnet18.ncnn.param","/repo/resnet18.ncnn.bin","/repo/resnet18_ncnn.py"]);
    expect(shellWrites("pnnx resnet18.onnx ncnnparam=gen/custom.param ncnnbin=gen/custom.bin", "/repo")).toEqual(["/repo/gen/custom.param","/repo/gen/custom.bin","/repo/resnet18.pnnx.param","/repo/resnet18.pnnx.bin","/repo/resnet18_pnnx.py","/repo/resnet18.pnnx.onnx","/repo/resnet18_ncnn.py"]);
    expect(shellWrites("pnnx --help", "/repo")).toEqual([]);
    expect(shellWrites("iree-compile gen/model.mlir --iree-hal-target-backends=llvm-cpu -o gen/model.vmfb", "/repo")).toEqual(["/repo/gen/model.vmfb"]);
    expect(shellWrites("iree-compile gen/model.mlir --iree-hal-target-backends=llvm-cpu", "/repo")).toEqual([]);
    expect(shellWrites("iree-opt gen/model.mlir --canonicalize -o gen/model_opt.mlir", "/repo")).toEqual(["/repo/gen/model_opt.mlir"]);
    expect(shellWrites("iree-opt gen/model.mlir --canonicalize", "/repo")).toEqual([]);
    expect(shellWrites("iree-import-onnx gen/model.onnx --opset-version 17 -o gen/model.mlir", "/repo")).toEqual(["/repo/gen/model.mlir"]);
    expect(shellWrites("iree-import-onnx gen/model.onnx --opset-version 17", "/repo")).toEqual([]);
    expect(shellWrites("mlir-opt gen/model.mlir --canonicalize -o=gen/model_opt.mlir", "/repo")).toEqual(["/repo/gen/model_opt.mlir"]);
    expect(shellWrites("mlir-opt gen/model.mlir --canonicalize", "/repo")).toEqual([]);
    expect(shellWrites("mo.py --input_model gen/model.onnx --output_dir gen/ir --model_name model --data_type FP16", "/repo")).toEqual(["/repo/gen/ir"]);
    expect(shellWrites("mo.py --input_model gen/model.onnx -o gen/ir", "/repo")).toEqual(["/repo/gen/ir"]);
    expect(shellWrites("mo.py --input_model gen/model.onnx", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("converter_lite --fmk=ONNX --modelFile=gen/model.onnx --outputFile=gen/model", "/repo")).toEqual(["/repo/gen/model.ms"]);
    expect(shellWrites("converter_lite --fmk=CAFFE --modelFile=gen/lenet.prototxt --weightFile=gen/lenet.caffemodel --outputFile=gen/lenet", "/repo")).toEqual(["/repo/gen/lenet.ms"]);
    expect(shellWrites("converter_lite --help", "/repo")).toEqual([]);
    expect(shellWrites("onnxoptimizer gen/model.onnx gen/model_opt.onnx", "/repo")).toEqual(["/repo/gen/model_opt.onnx"]);
    expect(shellWrites("python -m onnxoptimizer gen/model.onnx gen/model_opt.onnx -p eliminate_deadend", "/repo")).toEqual(["/repo/gen/model_opt.onnx"]);
    expect(shellWrites("onnxoptimizer --print_all_passes", "/repo")).toEqual([]);
    expect(shellWrites("vela --output-dir gen/results --accelerator-config ethos-u65-512 gen/model.tflite", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("vela gen/model.tflite", "/repo")).toEqual(["/repo/output"]);
    expect(shellWrites("vela --help", "/repo")).toEqual([]);
    expect(shellWrites("snpe-onnx-to-dlc --input_network gen/model.onnx --output_path gen/model.dlc --input_dim data 1,3,224,224", "/repo")).toEqual(["/repo/gen/model.dlc"]);
    expect(shellWrites("snpe-tensorflow-to-dlc --input_network gen/model.pb --output_path=gen/model.dlc", "/repo")).toEqual(["/repo/gen/model.dlc"]);
    expect(shellWrites("snpe-pytorch-to-dlc --input_network gen/model.pt -o gen/model.dlc", "/repo")).toEqual(["/repo/gen/model.dlc"]);
    expect(shellWrites("snpe-tflite-to-dlc --input_network gen/model.tflite --output_path gen/model.dlc", "/repo")).toEqual(["/repo/gen/model.dlc"]);
    expect(shellWrites("snpe-onnx-to-dlc --input_network gen/model.onnx", "/repo")).toEqual([]);
    expect(shellWrites("qnn-onnx-converter --input_network gen/model.onnx --output_path gen/model.cpp --input_list gen/input_list.txt", "/repo")).toEqual(["/repo/gen/model.cpp"]);
    expect(shellWrites("qairt-converter --input_network gen/model.onnx --output_path gen/model.dlc --target_backend HTP", "/repo")).toEqual(["/repo/gen/model.dlc"]);
    expect(shellWrites("snpe-dlc-quantize --input_dlc gen/model.dlc --input_list gen/input_list.txt --output_dlc gen/model_quantized.dlc", "/repo")).toEqual(["/repo/gen/model_quantized.dlc"]);
    expect(shellWrites("qairt-quantizer --input_dlc gen/model.dlc --input_list gen/input_list.txt --output_dlc gen/model_quantized.dlc", "/repo")).toEqual(["/repo/gen/model_quantized.dlc"]);
    expect(shellWrites("snpe-dlc-quantize --input_dlc gen/model.dlc --input_list gen/input_list.txt", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 iree-compile gen/model.mlir -o gen/model.vmfb", "/repo")).toEqual(["/repo/gen/model.vmfb"]);
    expect(shellWrites("sudo onnx2tf -i gen/model.onnx -o gen/saved_model", "/repo")).toEqual(["/repo/gen/saved_model"]);
    expect(shellWrites("iree-compile gen/model.mlir -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("onnxoptimizer gen/model.onnx gen/*.onnx", "/repo")).toEqual([]);
    expect(shellWrites("tensorflowjs_converter --help", "/repo")).toEqual([]);
    expect(shellWrites("ncnn2table --help", "/repo")).toEqual([]);
    expect(shellWrites("onnxsim gen/model.onnx gen/model_sim.onnx", "/repo")).toEqual([]);
    expect(shellWrites("trtexec --onnx=gen/model.onnx --saveEngine=gen/model.engine", "/repo")).toEqual([]);
    expect(shellWrites("tflite_convert --saved_model_dir=gen/saved_model --output_file=gen/model.tflite", "/repo")).toEqual([]);
    expect(shellWrites("optimum-cli export onnx --model org/model gen/onnx_model", "/repo")).toEqual([]);
    expect(shellWrites("paddle2onnx --model_dir gen/model --save_file gen/model.onnx", "/repo")).toEqual([]);
    expect(shellWrites("mnnconvert -f ONNX --modelFile gen/model.onnx --MNNModel gen/model.mnn", "/repo")).toEqual([]);
    expect(shellWrites("onnx2ncnn gen/model.onnx gen/model.param gen/model.bin", "/repo")).toEqual([]);
    expect(shellWrites("ncnnoptimize gen/model.param gen/model.bin gen/model_opt.param gen/model_opt.bin 1", "/repo")).toEqual([]);
    expect(shellWrites("ncnn2mem gen/model.param gen/model.bin gen/model.id.h gen/model.mem.h", "/repo")).toEqual([]);
    expect(shellWrites("fairseq-train gen/data-bin --save-dir gen/checkpoints", "/repo")).toEqual([]);
    expect(shellWrites("ludwig train --dataset gen/train.csv --output_directory gen/run", "/repo")).toEqual([]);
    expect(shellWrites("huggingface-cli download org/model --local-dir gen/model", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app main.c", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
    expect(shellWrites("tar -cf gen/a.tar gen/a", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf in.md", "/repo")).toEqual([]);
    expect(shellWrites("plow -c 20 https://example.com/", "/repo")).toEqual([]);
  });
});
