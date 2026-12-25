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

describe("shellWrites config-policy", () => {
  it("counts the file a configuration or policy tool writes, and only that file", () => {
    expect(shellWrites("terraform plan -out=gen/plan.tfplan", "/repo")).toEqual(["/repo/gen/plan.tfplan"]);
    expect(shellWrites("kustomize build overlays/prod -o gen/manifests.yaml", "/repo")).toEqual(["/repo/gen/manifests.yaml"]);
    expect(shellWrites("helm package chart -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("opa build -o gen/bundle.tar.gz policy", "/repo")).toEqual(["/repo/gen/bundle.tar.gz"]);
    expect(shellWrites("jsonnet -o gen/config.json config.jsonnet", "/repo")).toEqual(["/repo/gen/config.json"]);
    expect(shellWrites("ytt -f templates --output-files gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sops --output gen/secrets.enc.yaml -e secrets.yaml", "/repo")).toEqual(["/repo/gen/secrets.enc.yaml"]);
    expect(shellWrites("age -o gen/secrets.age -r age1example secrets.txt", "/repo")).toEqual(["/repo/gen/secrets.age"]);
    expect(shellWrites("nix build --out-link gen/result", "/repo")).toEqual(["/repo/gen/result"]);
    expect(shellWrites("cue export config.cue -o gen/config.json", "/repo")).toEqual(["/repo/gen/config.json"]);
    expect(shellWrites("dhall --file config.dhall --output gen/config.txt", "/repo")).toEqual(["/repo/gen/config.txt"]);
    expect(shellWrites("ansible-vault encrypt gen/secrets.yaml", "/repo")).toEqual(["/repo/gen/secrets.yaml"]);
    expect(shellWrites("cd gen && terraform plan -out=plan.tfplan", "/repo")).toEqual(["/repo/gen/plan.tfplan"]);
    expect(shellWrites("sudo opa build -o gen/bundle.tar.gz policy", "/repo")).toEqual(["/repo/gen/bundle.tar.gz"]);
    expect(shellWrites("terraform plan", "/repo")).toEqual([]);
    expect(shellWrites("helm lint chart", "/repo")).toEqual([]);
    expect(shellWrites("terraform -out -", "/repo")).toEqual([]);
    expect(shellWrites("terraform -out /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("terraform -out https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("terraform -out $OUT", "/repo")).toEqual([]);
    expect(shellWrites("terraform --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
