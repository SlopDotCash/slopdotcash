import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePrototypeAsset } from "../src/prototypes.ts";

describe("resolvePrototypeAsset", () => {
  it("serves video, audio and wasm assets as their type", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "proto-asset-"));
    fs.mkdirSync(path.join(root, "prototype"));
    for (const [file, type] of [["clip.mp4", "video/mp4"], ["clip.webm", "video/webm"], ["tone.mp3", "audio/mpeg"], ["mod.wasm", "application/wasm"], ["photo.avif", "image/avif"], ["font.otf", "font/otf"]] as const) {
      fs.writeFileSync(path.join(root, "prototype", file), "x");
      expect(resolvePrototypeAsset(root, file, "http://localhost").contentType, file).toBe(type);
    }
    fs.writeFileSync(path.join(root, "prototype", "data.bin"), "x");
    expect(resolvePrototypeAsset(root, "data.bin", "http://localhost").contentType).toBe("application/octet-stream");
  });
});
