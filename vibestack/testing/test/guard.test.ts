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

describe("shellWrites configuration and policy tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a configuration or policy tool writes, and nothing for cluster, check, list, show, help, version or neighbouring-family runs", () => {
    expect(shellWrites("tk export gen/manifests environments/default", "/repo")).toEqual(["/repo/gen/manifests"]);
    expect(shellWrites("tk export gen/manifests environments/dev environments/qa --recursive", "/repo")).toEqual(["/repo/gen/manifests"]);
    expect(shellWrites("tk export gen/manifests", "/repo")).toEqual([]);
    expect(shellWrites("tk init", "/repo")).toEqual(["/repo/jsonnetfile.json"]);
    expect(shellWrites("tk env add environments/dev --server https://kubernetes.example.com:6443 --namespace default", "/repo")).toEqual(["/repo/environments/dev/spec.json"]);
    expect(shellWrites("tk env set environments/dev --namespace production", "/repo")).toEqual(["/repo/environments/dev/spec.json"]);
    expect(shellWrites("tk env list", "/repo")).toEqual([]);
    expect(shellWrites("tk env remove environments/dev", "/repo")).toEqual([]);
    expect(shellWrites("tk fmt gen/main.jsonnet", "/repo")).toEqual(["/repo/gen/main.jsonnet"]);
    expect(shellWrites("tk fmt --test gen/main.jsonnet", "/repo")).toEqual([]);
    expect(shellWrites("tk show environments/default", "/repo")).toEqual([]);
    expect(shellWrites("tk diff environments/default", "/repo")).toEqual([]);
    expect(shellWrites("tk apply environments/default", "/repo")).toEqual([]);
    expect(shellWrites("tk eval environments/default", "/repo")).toEqual([]);
    expect(shellWrites("tk tool charts init", "/repo")).toEqual(["/repo/chartfile.yaml"]);
    expect(shellWrites("tk tool charts add stable/nginx --version 1.2.3", "/repo")).toEqual(["/repo/chartfile.yaml"]);
    expect(shellWrites("tk tool charts add-repo stable https://charts.example.com", "/repo")).toEqual(["/repo/chartfile.yaml"]);
    expect(shellWrites("tk tool charts vendor", "/repo")).toEqual(["/repo/charts"]);
    expect(shellWrites("vendir sync", "/repo")).toEqual(["/repo/vendir.lock.yml"]);
    expect(shellWrites("vendir sync -f vendir.prod.yml", "/repo")).toEqual(["/repo/vendir.lock.yml"]);
    expect(shellWrites("vendir sync --locked", "/repo")).toEqual([]);
    expect(shellWrites("vendir sync --directory gen/vendor=local/vendor", "/repo")).toEqual([]);
    expect(shellWrites("kcl fmt gen/main.k", "/repo")).toEqual(["/repo/gen/main.k"]);
    expect(shellWrites("kcl fmt gen/a.k gen/b.k", "/repo")).toEqual(["/repo/gen/a.k","/repo/gen/b.k"]);
    expect(shellWrites("kcl import gen/data.yaml", "/repo")).toEqual(["/repo/gen/data.k"]);
    expect(shellWrites("kcl import -m yaml gen/data.yaml -o gen/data.k", "/repo")).toEqual(["/repo/gen/data.k"]);
    expect(shellWrites("kcl import --mode json gen/data.json --output gen/model.k", "/repo")).toEqual(["/repo/gen/model.k"]);
    expect(shellWrites("kcl import gen/data.yaml -o -", "/repo")).toEqual([]);
    expect(shellWrites("kcl run gen/main.k", "/repo")).toEqual([]);
    expect(shellWrites("kcl lint gen/main.k", "/repo")).toEqual([]);
    expect(shellWrites("kcl vet gen/main.k", "/repo")).toEqual([]);
    expect(shellWrites("kcl test gen/main.k", "/repo")).toEqual([]);
    expect(shellWrites("kcl mod init", "/repo")).toEqual(["/repo/kcl.mod"]);
    expect(shellWrites("kcl mod init mypackage --version 0.1.0", "/repo")).toEqual(["/repo/mypackage/kcl.mod"]);
    expect(shellWrites("kcl mod add example.com/pkg --version 0.1.0", "/repo")).toEqual(["/repo/kcl.mod","/repo/kcl.mod.lock"]);
    expect(shellWrites("kcl mod remove example.com/pkg", "/repo")).toEqual(["/repo/kcl.mod","/repo/kcl.mod.lock"]);
    expect(shellWrites("kcl mod update", "/repo")).toEqual(["/repo/kcl.mod","/repo/kcl.mod.lock"]);
    expect(shellWrites("kcl mod search pkg", "/repo")).toEqual([]);
    expect(shellWrites("kcl mod metadata", "/repo")).toEqual([]);
    expect(shellWrites("kcl doc generate --file-path gen/pkg --target gen/docs", "/repo")).toEqual(["/repo/gen/docs"]);
    expect(shellWrites("kcl doc generate --format html", "/repo")).toEqual([]);
    expect(shellWrites("regal fix gen/policy.rego", "/repo")).toEqual(["/repo/gen/policy.rego"]);
    expect(shellWrites("regal fix gen/a.rego gen/b.rego", "/repo")).toEqual(["/repo/gen/a.rego","/repo/gen/b.rego"]);
    expect(shellWrites("regal fix --dry-run gen/policy.rego", "/repo")).toEqual([]);
    expect(shellWrites("regal lint gen/policy.rego", "/repo")).toEqual([]);
    expect(shellWrites("regal test gen/policy.rego", "/repo")).toEqual([]);
    expect(shellWrites("regal parse gen/policy.rego", "/repo")).toEqual([]);
    expect(shellWrites("regal new rule --category naming --name foo-bar", "/repo")).toEqual(["/repo/.regal/rules"]);
    expect(shellWrites("regal new rule --category naming --name foo-bar --output gen/rules", "/repo")).toEqual(["/repo/gen/rules"]);
    expect(shellWrites("helm-docs", "/repo")).toEqual(["/repo/README.md"]);
    expect(shellWrites("helm-docs --chart-search-root charts", "/repo")).toEqual(["/repo/README.md"]);
    expect(shellWrites("helm-docs -c charts -g charts/myapp", "/repo")).toEqual(["/repo/README.md"]);
    expect(shellWrites("helm-docs --output-file CUSTOM.md", "/repo")).toEqual(["/repo/CUSTOM.md"]);
    expect(shellWrites("helm-docs -o CUSTOM.md", "/repo")).toEqual(["/repo/CUSTOM.md"]);
    expect(shellWrites("helm-docs --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("helm-docs -d", "/repo")).toEqual([]);
    expect(shellWrites("terraform-docs markdown table --output-file README.md --output-mode inject modules/vpc", "/repo")).toEqual(["/repo/README.md"]);
    expect(shellWrites("terraform-docs markdown --output-file gen/module.md modules/vpc", "/repo")).toEqual(["/repo/gen/module.md"]);
    expect(shellWrites("terraform-docs json --output-file gen/module.json modules/vpc", "/repo")).toEqual(["/repo/gen/module.json"]);
    expect(shellWrites("terraform-docs yaml --output-file gen/module.yaml modules/vpc", "/repo")).toEqual(["/repo/gen/module.yaml"]);
    expect(shellWrites("terraform-docs markdown table modules/vpc", "/repo")).toEqual([]);
    expect(shellWrites("terraform-docs modules/vpc", "/repo")).toEqual([]);
    expect(shellWrites("kyverno apply policy.yaml --resource gen/pod.yaml -o gen/mutated.yaml", "/repo")).toEqual(["/repo/gen/mutated.yaml"]);
    expect(shellWrites("kyverno apply policy.yaml --resource gen/pod.yaml --output gen/mutated", "/repo")).toEqual(["/repo/gen/mutated"]);
    expect(shellWrites("kyverno apply policy.yaml --resource gen/pod.yaml --output-file gen/mutated.yaml", "/repo")).toEqual(["/repo/gen/mutated.yaml"]);
    expect(shellWrites("kyverno apply policy.yaml --resource gen/pod.yaml --output-dir gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("kyverno apply policy.yaml --resource gen/pod.yaml", "/repo")).toEqual([]);
    expect(shellWrites("kyverno apply policy.yaml --resource gen/pod.yaml --output-format json", "/repo")).toEqual([]);
    expect(shellWrites("kyverno test gen/tests", "/repo")).toEqual([]);
    expect(shellWrites("kyverno create test --name example", "/repo")).toEqual([]);
    expect(shellWrites("conftest pull ghcr.io/example/policies:latest", "/repo")).toEqual(["/repo/policy"]);
    expect(shellWrites("conftest pull --policy gen/policies ghcr.io/example/policies:latest", "/repo")).toEqual(["/repo/gen/policies"]);
    expect(shellWrites("conftest pull -p gen/policies ghcr.io/example/policies:latest", "/repo")).toEqual(["/repo/gen/policies"]);
    expect(shellWrites("conftest update", "/repo")).toEqual(["/repo/policy"]);
    expect(shellWrites("conftest test --policy policy gen/deployment.yaml", "/repo")).toEqual([]);
    expect(shellWrites("conftest test -o json gen/deployment.yaml", "/repo")).toEqual([]);
    expect(shellWrites("conftest verify --policy policy", "/repo")).toEqual([]);
    expect(shellWrites("conftest push ghcr.io/example/policies:latest", "/repo")).toEqual([]);
    expect(shellWrites("terrascan scan -d gen/iac --log-output-dir gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("terrascan scan -o json -d gen/iac", "/repo")).toEqual([]);
    expect(shellWrites("terrascan scan", "/repo")).toEqual([]);
    expect(shellWrites("terrascan init", "/repo")).toEqual([]);
    expect(shellWrites("tilt up --output-snapshot-on-exit gen/snapshot.json", "/repo")).toEqual(["/repo/gen/snapshot.json"]);
    expect(shellWrites("tilt ci --output-snapshot-on-exit gen/snapshot.json", "/repo")).toEqual(["/repo/gen/snapshot.json"]);
    expect(shellWrites("tilt up", "/repo")).toEqual([]);
    expect(shellWrites("tilt down", "/repo")).toEqual([]);
    expect(shellWrites("tilt doctor", "/repo")).toEqual([]);
    expect(shellWrites("tilt logs -f", "/repo")).toEqual([]);
    expect(shellWrites("kctrl package release --version 1.0.0 --yes", "/repo")).toEqual(["/repo/package.yml","/repo/metadata.yml"]);
    expect(shellWrites("kctrl package repository release --yes", "/repo")).toEqual([]);
    expect(shellWrites("devenv init", "/repo")).toEqual(["/repo/devenv.yaml","/repo/devenv.nix","/repo/.envrc"]);
    expect(shellWrites("devenv update", "/repo")).toEqual(["/repo/devenv.lock"]);
    expect(shellWrites("devenv shell", "/repo")).toEqual([]);
    expect(shellWrites("devenv test", "/repo")).toEqual([]);
    expect(shellWrites("devenv info", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 tk export gen/manifests environments/default", "/repo")).toEqual(["/repo/gen/manifests"]);
    expect(shellWrites("sudo vendir sync", "/repo")).toEqual(["/repo/vendir.lock.yml"]);
    expect(shellWrites("npx helm-docs", "/repo")).toEqual(["/repo/README.md"]);
    expect(shellWrites("uv run kcl fmt gen/main.k", "/repo")).toEqual(["/repo/gen/main.k"]);
    expect(shellWrites("tk export gen/manifests environments/default > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/manifests"]);
    expect(shellWrites("helm-docs | tee gen/tee.log", "/repo")).toEqual(["/repo/README.md","/repo/gen/tee.log"]);
    expect(shellWrites("vendir sync && devenv init", "/repo")).toEqual(["/repo/vendir.lock.yml","/repo/devenv.yaml","/repo/devenv.nix","/repo/.envrc"]);
    expect(shellWrites("helm template myapp charts/myapp", "/repo")).toEqual([]);
    expect(shellWrites("kustomize build overlays/prod", "/repo")).toEqual([]);
    expect(shellWrites("opa eval --data policy.rego data.example", "/repo")).toEqual([]);
    expect(shellWrites("kubeconform gen/deployment.yaml", "/repo")).toEqual([]);
    expect(shellWrites("kube-linter lint gen/deployment.yaml", "/repo")).toEqual([]);
    expect(shellWrites("kube-score score gen/deployment.yaml", "/repo")).toEqual([]);
    expect(shellWrites("gator verify gen/policy.yaml", "/repo")).toEqual([]);
    expect(shellWrites("datree test gen/deployment.yaml", "/repo")).toEqual([]);
    expect(shellWrites("spruce merge gen/base.yaml gen/overlay.yaml", "/repo")).toEqual([]);
    expect(shellWrites("mustache gen/data.json gen/template.mustache", "/repo")).toEqual([]);
    expect(shellWrites("vals eval -f gen/secrets.yaml", "/repo")).toEqual([]);
    expect(shellWrites("chamber env app", "/repo")).toEqual([]);
    expect(shellWrites("kapp deploy -a myapp -f gen/app.yaml", "/repo")).toEqual([]);
    expect(shellWrites("salt-call state.apply", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app gen/main.c", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf gen/in.md", "/repo")).toEqual([]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual([]);
    expect(shellWrites("tk export $OUT environments/default", "/repo")).toEqual([]);
    expect(shellWrites("kyverno apply policy.yaml --resource gen/pod.yaml -o gen/*.yaml", "/repo")).toEqual([]);
  });
});
