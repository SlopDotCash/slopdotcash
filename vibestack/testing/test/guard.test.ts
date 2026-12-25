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

describe("shellWrites configuration or policy tools", () => {
  it("counts the file a configuration or policy tool writes", () => {
    expect(shellWrites("terraform plan -out=gen/plan.tfplan", "/repo")).toEqual(["/repo/gen/plan.tfplan"]);
    expect(shellWrites("tofu plan -out gen/plan.tfplan", "/repo")).toEqual(["/repo/gen/plan.tfplan"]);
    expect(shellWrites("helm template mychart ./chart --output-dir gen/manifests", "/repo")).toEqual(["/repo/gen/manifests"]);
    expect(shellWrites("helm package ./chart -d gen/packages", "/repo")).toEqual(["/repo/gen/packages"]);
    expect(shellWrites("helm pull bitnami/nginx --destination gen/charts", "/repo")).toEqual(["/repo/gen/charts"]);
    expect(shellWrites("helm create gen/mychart", "/repo")).toEqual(["/repo/gen/mychart"]);
    expect(shellWrites("kustomize build overlays/prod -o gen/manifests.yaml", "/repo")).toEqual(["/repo/gen/manifests.yaml"]);
    expect(shellWrites("kubectl kustomize overlays/prod -o gen/manifests.yaml", "/repo")).toEqual(["/repo/gen/manifests.yaml"]);
    expect(shellWrites("opa build -b policies -o gen/bundle.tar.gz", "/repo")).toEqual(["/repo/gen/bundle.tar.gz"]);
    expect(shellWrites("checkov -d . -o json --output-file-path gen/checkov.json", "/repo")).toEqual(["/repo/gen/checkov.json"]);
    expect(shellWrites("tfsec . --out gen/tfsec.json", "/repo")).toEqual(["/repo/gen/tfsec.json"]);
    expect(shellWrites("jsonnet -o gen/config.json main.jsonnet", "/repo")).toEqual(["/repo/gen/config.json"]);
    expect(shellWrites("jsonnet -m gen/configs main.jsonnet", "/repo")).toEqual(["/repo/gen/configs"]);
    expect(shellWrites("cue export ./... -o gen/config.json", "/repo")).toEqual(["/repo/gen/config.json"]);
    expect(shellWrites("pulumi stack export --file gen/stack.json", "/repo")).toEqual(["/repo/gen/stack.json"]);
    expect(shellWrites("sops --encrypt --output gen/secret.enc.yaml secret.yaml", "/repo")).toEqual(["/repo/gen/secret.enc.yaml"]);
    expect(shellWrites("ansible-vault encrypt --output gen/vault.yml secrets.yml", "/repo")).toEqual(["/repo/gen/vault.yml"]);
    expect(shellWrites("dhall-to-json --file config.dhall --output gen/config.json", "/repo")).toEqual(["/repo/gen/config.json"]);
    expect(shellWrites("sudo terraform plan -out=gen/plan.tfplan", "/repo")).toEqual(["/repo/gen/plan.tfplan"]);
    expect(shellWrites("cd gen && jsonnet -o config.json main.jsonnet", "/repo")).toEqual(["/repo/gen/config.json"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("terraform plan", "/repo")).toEqual([]);
    expect(shellWrites("terraform apply gen/plan.tfplan", "/repo")).toEqual([]);
    expect(shellWrites("helm template mychart ./chart", "/repo")).toEqual([]);
    expect(shellWrites("kubectl get pods -o json", "/repo")).toEqual([]);
    expect(shellWrites("opa eval data.policies", "/repo")).toEqual([]);
    expect(shellWrites("checkov -d . -o json", "/repo")).toEqual([]);
    expect(shellWrites("sops --decrypt gen/secret.enc.yaml", "/repo")).toEqual([]);
    expect(shellWrites("pulumi stack export", "/repo")).toEqual([]);
  });
});
