import { describe, expect, it } from "vitest";
import { defaultPathReason } from "../src/ready/protectedPaths.ts";

describe("slopbot protected paths", () => {
  it("a modern binary file is a protected path", () => {
    for (const path of ["assets/hero.avif", "assets/photo.HEIC", "media/theme.flac", "media/clip.mkv", "models/weights.safetensors", "models/model.gguf", "models/model.onnx", "data/table.parquet"]) {
      expect(defaultPathReason(path)).toBe("a binary file or a file without a text diff");
    }
    expect(defaultPathReason("src/parser.ts")).toBeNull();
  });
});
