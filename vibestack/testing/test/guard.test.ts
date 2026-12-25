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

describe("shellWrites gltf-usd-asset", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("gltfpack -i model.gltf -o gen/model.glb", "/repo")).toEqual(["/repo/gen/model.glb"]);
    expect(shellWrites("obj2gltf -i model.obj -o gen/model.gltf", "/repo")).toEqual(["/repo/gen/model.gltf"]);
    expect(shellWrites("fbx2gltf -i model.fbx -o gen/model", "/repo")).toEqual(["/repo/gen/model"]);
    expect(shellWrites("fbx2gltf --input model.fbx --output gen/model.glb", "/repo")).toEqual(["/repo/gen/model.glb"]);
    expect(shellWrites("collada2gltf -i model.dae -o gen/model.gltf", "/repo")).toEqual(["/repo/gen/model.gltf"]);
    expect(shellWrites("gltf-pipeline -i model.gltf -o gen/model.glb", "/repo")).toEqual(["/repo/gen/model.glb"]);
    expect(shellWrites("assimp export model.obj gen/model.gltf", "/repo")).toEqual(["/repo/gen/model.gltf"]);
    expect(shellWrites("assimp export model.fbx gen/model.obj", "/repo")).toEqual(["/repo/gen/model.obj"]);
    expect(shellWrites("usdcat --out gen/scene.usda scene.usd", "/repo")).toEqual(["/repo/gen/scene.usda"]);
    expect(shellWrites("usdzip gen/scene.usdz scene.usd", "/repo")).toEqual(["/repo/gen/scene.usdz"]);
    expect(shellWrites("cd gen && gltfpack -i ../model.gltf -o model.glb", "/repo")).toEqual(["/repo/gen/model.glb"]);
    expect(shellWrites("sudo obj2gltf -i model.obj -o gen/model.gltf", "/repo")).toEqual(["/repo/gen/model.gltf"]);
    expect(shellWrites("assimp info model.obj", "/repo")).toEqual([]);
    expect(shellWrites("gltfpack --help", "/repo")).toEqual([]);
    expect(shellWrites("gltfpack -i model.gltf -o -", "/repo")).toEqual([]);
    expect(shellWrites("obj2gltf -i model.obj -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("gltf-pipeline -i model.gltf -o https://example.com/model.glb", "/repo")).toEqual([]);
    expect(shellWrites("usdcat --out $OUT scene.usd", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
