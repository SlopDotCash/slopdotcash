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

describe("shellWrites infrastructure tools", () => {
  it("counts the file an infrastructure-as-code or deployment tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/redirect.txt", ["/repo/gen/redirect.txt"]],
    ["echo x | tee gen/tee.txt", ["/repo/gen/tee.txt"]],
    ["terraform plan -out=gen/tfplan", ["/repo/gen/tfplan"]],
    ["terraform plan -out gen/tfplan -var-file=gen/vars.tfvars -var region=eu", ["/repo/gen/tfplan"]],
    ["terraform -chdir=infra plan -out=gen/tfplan", ["/repo/infra/gen/tfplan"]],
    ["terraform plan", []],
    ["terraform plan -destroy -out=gen/destroy.plan", ["/repo/gen/destroy.plan"]],
    ["terraform apply -state-out=gen/state.tfstate -backup=gen/state.bak gen/tfplan", ["/repo/gen/state.tfstate", "/repo/gen/state.bak"]],
    ["terraform apply -auto-approve", []],
    ["terraform destroy -state=gen/state.tfstate -backup=gen/state.bak", ["/repo/gen/state.tfstate", "/repo/gen/state.bak"]],
    ["terraform init", ["/repo/.terraform"]],
    ["terraform init -backend=false", ["/repo/.terraform"]],
    ["terraform providers mirror gen/mirror", ["/repo/gen/mirror"]],
    ["terraform providers lock -platform=linux_amd64", ["/repo/.terraform.lock.hcl"]],
    ["terraform providers schema -json", []],
    ["terraform test -junit-xml=gen/report.xml", ["/repo/gen/report.xml"]],
    ["terraform test", []],
    ["terraform state mv -state-out=gen/new.tfstate -backup=gen/state.bak aws_s3_bucket.a aws_s3_bucket.b", ["/repo/gen/new.tfstate", "/repo/gen/state.bak"]],
    ["terraform state pull", []],
    ["terraform import -state-out=gen/state.tfstate aws_s3_bucket.b bucket-name", ["/repo/gen/state.tfstate"]],
    ["terraform validate", []],
    ["terraform output -json", []],
    ["tofu plan -out=gen/tfplan", ["/repo/gen/tfplan"]],
    ["tofu init", ["/repo/.terraform"]],
    ["terragrunt plan -out=gen/tfplan", ["/repo/gen/tfplan"]],
    ["terragrunt --terragrunt-working-dir infra plan -out=gen/tfplan", ["/repo/infra/gen/tfplan"]],
    ["terragrunt render --format json --out gen/render.json", ["/repo/gen/render.json"]],
    ["terragrunt apply -state-out=gen/state.tfstate", ["/repo/gen/state.tfstate"]],
    ["pulumi stack export --file gen/stack.json", ["/repo/gen/stack.json"]],
    ["pulumi stack export", []],
    ["pulumi stack import --file gen/stack.json", []],
    ["pulumi -C infra stack export --file gen/stack.json", ["/repo/infra/gen/stack.json"]],
    ["pulumi config set --stack prod aws:region eu-west-1", ["/repo/Pulumi.prod.yaml"]],
    ["pulumi config set aws:region eu-west-1", []],
    ["pulumi config remove --stack prod aws:region", ["/repo/Pulumi.prod.yaml"]],
    ["pulumi stack init staging", ["/repo/Pulumi.staging.yaml"]],
    ["pulumi new aws-typescript --dir gen/app", ["/repo/gen/app"]],
    ["pulumi new aws-typescript", ["/repo"]],
    ["pulumi convert --from terraform --out gen/app", ["/repo/gen/app"]],
    ["pulumi import aws:s3/bucket:Bucket bucket --out gen/bucket.ts", ["/repo/gen/bucket.ts"]],
    ["pulumi preview --json", []],
    ["pulumi up --yes", []],
    ["pulumi stack output", []],
    ["helm template app gen/chart --output-dir gen/manifests", ["/repo/gen/manifests"]],
    ["helm template app gen/chart", []],
    ["helm --namespace prod template app gen/chart --output-dir=gen/manifests", ["/repo/gen/manifests"]],
    ["helm package gen/chart --destination gen/charts", ["/repo/gen/charts"]],
    ["helm package gen/chart", ["/repo"]],
    ["helm pull bitnami/nginx --destination gen/charts --version 1.2.3", ["/repo/gen/charts"]],
    ["helm pull oci://registry.example/chart --untar --untardir gen/charts", ["/repo/gen/charts"]],
    ["helm repo index gen/charts --merge gen/old-index.yaml", ["/repo/gen/charts/index.yaml"]],
    ["helm create gen/mychart", ["/repo/gen/mychart"]],
    ["helm dependency update gen/chart", ["/repo/gen/chart/Chart.lock", "/repo/gen/chart/charts"]],
    ["helm dependency build", ["/repo/Chart.lock", "/repo/charts"]],
    ["helm dependency list gen/chart", []],
    ["helm lint gen/chart", []],
    ["helm install app gen/chart --dry-run", []],
    ["helm show values gen/chart", []],
    ["kubectl kustomize gen/overlay -o gen/manifests.yaml", ["/repo/gen/manifests.yaml"]],
    ["kubectl kustomize gen/overlay", []],
    ["kustomize build gen/overlay --output gen/manifests.yaml", ["/repo/gen/manifests.yaml"]],
    ["kustomize build gen/overlay -o gen/rendered", ["/repo/gen/rendered"]],
    ["kustomize create --namespace prod", ["/repo/kustomization.yaml"]],
    ["kustomize edit set image app=app:v2", ["/repo/kustomization.yaml"]],
    ["kubectl cp prod/app-0:/etc/hosts gen/hosts", ["/repo/gen/hosts"]],
    ["kubectl cp gen/hosts prod/app-0:/etc/hosts", []],
    ["kubectl -n prod cp app-0:/var/log/app.log gen/app.log -c main", ["/repo/gen/app.log"]],
    ["kubectl config set-context prod --cluster=prod --user=admin --kubeconfig gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["kubectl config set-cluster prod --server=https://example.invalid --kubeconfig=gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["kubectl config use-context prod", []],
    ["kubectl get pods -o yaml", []],
    ["kubectl apply -f gen/manifests.yaml", []],
    ["kubectl create deployment app --image=nginx --dry-run=client -o yaml", []],
    ["kubectl --profile=cpu --profile-output=gen/cpu.prof get pods", ["/repo/gen/cpu.prof"]],
    ["oc cp app-0:/etc/hosts gen/hosts", ["/repo/gen/hosts"]],
    ["oc config set-context prod --cluster=prod --kubeconfig gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["kind create cluster --name dev --kubeconfig gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["kind create cluster --name dev", []],
    ["kind export logs gen/logs", ["/repo/gen/logs"]],
    ["kind export logs", ["/repo"]],
    ["kind export kubeconfig --name dev --kubeconfig gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["kind get clusters", []],
    ["eksctl create cluster --name prod --kubeconfig gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["eksctl utils write-kubeconfig --cluster prod --kubeconfig gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["eksctl get cluster --name prod -o yaml", []],
    ["ansible --tree gen/logs -i gen/inventory all -m ping", ["/repo/gen/logs"]],
    ["ansible-playbook -i gen/inventory gen/site.yml --check", []],
    ["ansible-galaxy install geerlingguy.docker -p gen/roles", ["/repo/gen/roles"]],
    ["ansible-galaxy role install geerlingguy.docker --roles-path gen/roles", ["/repo/gen/roles"]],
    ["ansible-galaxy collection install community.general -p gen/collections", ["/repo/gen/collections"]],
    ["ansible-galaxy install geerlingguy.docker", []],
    ["ansible-galaxy init myrole --init-path gen/roles", ["/repo/gen/roles/myrole"]],
    ["ansible-galaxy init myrole", ["/repo/myrole"]],
    ["ansible-galaxy collection init myns.mycol --init-path gen/collections", ["/repo/gen/collections/myns/mycol"]],
    ["ansible-vault encrypt gen/secrets.yml", ["/repo/gen/secrets.yml"]],
    ["ansible-vault decrypt gen/secrets.yml --output gen/plain.yml", ["/repo/gen/plain.yml"]],
    ["ansible-vault create gen/secrets.yml", ["/repo/gen/secrets.yml"]],
    ["ansible-vault edit gen/secrets.yml", ["/repo/gen/secrets.yml"]],
    ["ansible-vault view gen/secrets.yml", []],
    ["ansible-vault encrypt_string --vault-password-file gen/pass secret --name api_key", []],
    ["ansible-vault rekey gen/secrets.yml --new-vault-password-file gen/newpass", ["/repo/gen/secrets.yml"]],
    ["cdk synth --output gen/cdk.out", ["/repo/gen/cdk.out"]],
    ["cdk synth", ["/repo/cdk.out"]],
    ["cdk deploy --outputs-file gen/outputs.json", ["/repo/cdk.out", "/repo/gen/outputs.json"]],
    ["cdk diff", ["/repo/cdk.out"]],
    ["cdk init app --language typescript", ["/repo"]],
    ["sam build --build-dir gen/build", ["/repo/gen/build"]],
    ["sam build", ["/repo/.aws-sam/build"]],
    ["sam package --output-template-file gen/packaged.yaml --s3-bucket artifacts", ["/repo/gen/packaged.yaml"]],
    ["sam deploy --template-file gen/packaged.yaml", []],
    ["sam init --output-dir gen --name app", ["/repo/gen/app"]],
    ["sam init --name app", ["/repo/app"]],
    ["sam validate", []],
    ["aws cloudformation package --template-file gen/template.yaml --output-template-file gen/packaged.yaml --s3-bucket artifacts", ["/repo/gen/packaged.yaml"]],
    ["aws cloudformation deploy --template-file gen/packaged.yaml --stack-name prod", []],
    ["aws eks update-kubeconfig --name prod --kubeconfig gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["aws eks update-kubeconfig --name prod", []],
    ["serverless package --package gen/package", ["/repo/gen/package"]],
    ["sls package", ["/repo/.serverless"]],
    ["sls deploy --package gen/package", []],
    ["sls deploy", ["/repo/.serverless"]],
    ["sls create --template aws-nodejs --path gen/app", ["/repo/gen/app"]],
    ["sls print", []],
    ["az bicep build --file gen/main.bicep --outfile gen/main.json", ["/repo/gen/main.json"]],
    ["az bicep build --file gen/main.bicep --outdir gen/out", ["/repo/gen/out/main.json"]],
    ["az bicep build --file gen/main.bicep", ["/repo/gen/main.json"]],
    ["az bicep decompile --file gen/main.json --outfile gen/main.bicep", ["/repo/gen/main.bicep"]],
    ["az aks get-credentials --resource-group prod --name prod --file gen/kubeconfig", ["/repo/gen/kubeconfig"]],
    ["az deployment group create --template-file gen/main.json --resource-group prod", []],
    ["bicep build gen/main.bicep --outdir gen/out", ["/repo/gen/out/main.json"]],
    ["bicep generate-params gen/main.bicep --outfile gen/main.parameters.json", ["/repo/gen/main.parameters.json"]],
    ["bicep generate-params gen/main.bicep", ["/repo/gen/main.parameters.json"]],
    ["kpt pkg get https://github.com/example/config gen/config", ["/repo/gen/config"]],
    ["kpt pkg init gen/config", ["/repo/gen/config"]],
    ["kpt fn render gen/config --output gen/rendered", ["/repo/gen/rendered"]],
    ["kpt fn render gen/config", ["/repo/gen/config"]],
    ["kpt fn render --output stdout gen/config", []],
    ["kpt live init gen/config", ["/repo/gen/config/resourcegroup.yaml"]],
    ["ytt -f gen/config --output-files gen/rendered", ["/repo/gen/rendered"]],
    ["ytt -f gen/config -o yaml", []],
    ["kapitan compile --output-path gen/compiled", ["/repo/gen/compiled"]],
    ["kapitan compile", ["/repo/compiled"]],
    ["jsonnet -o gen/config.json gen/config.jsonnet", ["/repo/gen/config.json"]],
    ["jsonnet -m gen/out gen/config.jsonnet", ["/repo/gen/out"]],
    ["jsonnet gen/config.jsonnet", []],
    ["cue export -o gen/config.json gen/config.cue", ["/repo/gen/config.json"]],
    ["cue export gen/config.cue", []],
    ["cue def -o gen/schema.json gen/schema.cue", ["/repo/gen/schema.json"]],
    ["nix build --out-link gen/result .#app", ["/repo/gen/result"]],
    ["nix build .#app", ["/repo/result"]],
    ["nix build --no-link .#app", []],
    ["nix flake update", ["/repo/flake.lock"]],
    ["nix flake lock --update-input nixpkgs", ["/repo/flake.lock"]],
    ["nix develop --profile gen/profile", ["/repo/gen/profile"]],
    ["nix-build -o gen/result gen/default.nix", ["/repo/gen/result"]],
    ["nix-build --no-out-link gen/default.nix", []],
    ["nix eval --json .#version", []],
    ["consul snapshot save gen/backup.snap", ["/repo/gen/backup.snap"]],
    ["consul snapshot restore gen/backup.snap", []],
    ["nomad operator snapshot save gen/backup.snap", ["/repo/gen/backup.snap"]],
    ["nomad job plan gen/job.nomad", []],
    ["vault operator raft snapshot save gen/backup.snap", ["/repo/gen/backup.snap"]],
    ["vault kv get secret/app", []],
    ["etcdctl snapshot save gen/backup.db", ["/repo/gen/backup.db"]],
    ["etcdctl snapshot restore gen/backup.db --data-dir gen/data.etcd", ["/repo/gen/data.etcd"]],
    ["etcdctl snapshot status gen/backup.db", []],
    ["etcdutl snapshot restore gen/backup.db --data-dir gen/data.etcd", ["/repo/gen/data.etcd"]],
    ["pnpm exec cdk synth --output gen/cdk.out", ["/repo/gen/cdk.out"]],
    ["npx cdk synth", ["/repo/cdk.out"]],
    ["uvx --from ansible-core ansible-vault encrypt gen/secrets.yml", ["/repo/gen/secrets.yml"]],
    ["sudo terraform plan -out=gen/tfplan", ["/repo/gen/tfplan"]],
    ["go run github.com/example/kustomize build gen/overlay -o gen/rendered.yaml", ["/repo/gen/rendered.yaml"]],
    ["pnpm run deploy", []],
    ["terraform plan -out=$DEST", []],
    ["helm template app gen/chart --output-dir -", []],
    ["kubectl kustomize gen/overlay -o -", []],
    ["terraform --version", []],
    ["helm --help", []],
    ["echo terraform plan -out=gen/tfplan", []],
    ["constructor gen/x", []],
    ["toString gen/x", []],
    ["hasOwnProperty gen/x", []],
    ["__proto__ gen/x", []],
    ["valueOf gen/x", []],
    ["isPrototypeOf gen/x", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
