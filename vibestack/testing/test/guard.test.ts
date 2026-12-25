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

describe("fix(guard): count the file a shader compiler writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("glslangValidator -V shader.vert -o gen/shader.spv", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("glslangValidator -V -o gen/shader.spv shader.frag", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("glslc shader.vert -o gen/shader.spv", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("glslc -fshader-stage=fragment shader.frag -ogen/shader.spv", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("spirv-as shader.spvasm -o gen/shader.spv", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("spirv-dis shader.spv -o gen/shader.spvasm", "/repo")).toEqual(["/repo/gen/shader.spvasm"]);
    expect(shellWrites("dxc -T vs_6_0 -E main shader.hlsl -Fo gen/shader.dxil", "/repo")).toEqual(["/repo/gen/shader.dxil"]);
    expect(shellWrites("dxc -T ps_6_0 -E main shader.hlsl -Fo=gen/shader.dxil", "/repo")).toEqual(["/repo/gen/shader.dxil"]);
    expect(shellWrites("slangc shader.slang -target spirv -o gen/shader.spv", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("tint shader.wgsl -f msl -o gen/shader.msl", "/repo")).toEqual(["/repo/gen/shader.msl"]);
    expect(shellWrites("cd gen && glslc ../shader.vert -o shader.spv", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("sudo spirv-as shader.spvasm -o gen/shader.spv", "/repo")).toEqual(["/repo/gen/shader.spv"]);
    expect(shellWrites("glslc --help", "/repo")).toEqual([]);
    expect(shellWrites("glslangValidator -V shader.vert -o -", "/repo")).toEqual([]);
    expect(shellWrites("spirv-dis shader.spv -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("dxc -T vs_6_0 shader.hlsl -Fo https://example.com/shader.dxil", "/repo")).toEqual([]);
    expect(shellWrites("tint shader.wgsl -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("glslc shader.vert", "/repo")).toEqual([]);
  });
});
