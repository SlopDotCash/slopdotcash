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

describe("shellWrites cloud-provider CLIs", () => {
  it("counts the file a cloud-provider CLI writes", () => {
    expect(shellWrites("aws cloudformation package --template-file template.yaml --s3-bucket bucket --output-template-file gen/packaged.yaml", "/repo")).toEqual(["/repo/gen/packaged.yaml"]);
    expect(shellWrites("aws eks update-kubeconfig --name cluster --kubeconfig gen/kubeconfig", "/repo")).toEqual(["/repo/gen/kubeconfig"]);
    expect(shellWrites("gcloud iam service-accounts keys create gen/key.json --iam-account=app@example.iam.gserviceaccount.com", "/repo")).toEqual(["/repo/gen/key.json"]);
    expect(shellWrites("az aks get-credentials --name cluster --resource-group rg --file gen/kubeconfig", "/repo")).toEqual(["/repo/gen/kubeconfig"]);
    expect(shellWrites("az bicep build --file main.bicep --outfile gen/main.json", "/repo")).toEqual(["/repo/gen/main.json"]);
    expect(shellWrites("az keyvault secret download --vault-name vault --name secret --file gen/secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt"]);
    expect(shellWrites("oci ce cluster create-kubeconfig --cluster-id ocid1.cluster --file gen/kubeconfig", "/repo")).toEqual(["/repo/gen/kubeconfig"]);
    expect(shellWrites("eksctl utils write-kubeconfig --cluster=cluster --kubeconfig gen/kubeconfig", "/repo")).toEqual(["/repo/gen/kubeconfig"]);
    expect(shellWrites("sam package --s3-bucket bucket --output-template-file gen/packaged.yaml", "/repo")).toEqual(["/repo/gen/packaged.yaml"]);
    expect(shellWrites("sam build --build-dir gen/build", "/repo")).toEqual(["/repo/gen/build"]);
    expect(shellWrites("cdk synth --output gen/cdk.out", "/repo")).toEqual(["/repo/gen/cdk.out"]);
    expect(shellWrites("oc extract secret/app --to=gen/secrets", "/repo")).toEqual(["/repo/gen/secrets"]);
    expect(shellWrites("openstack keypair create --private-key gen/key.pem mykey", "/repo")).toEqual(["/repo/gen/key.pem"]);
    expect(shellWrites("sudo aws eks update-kubeconfig --name cluster --kubeconfig gen/kubeconfig", "/repo")).toEqual(["/repo/gen/kubeconfig"]);
    expect(shellWrites("cd gen && cdk synth --output cdk.out", "/repo")).toEqual(["/repo/gen/cdk.out"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("aws ec2 describe-instances --output json", "/repo")).toEqual([]);
    expect(shellWrites("aws s3 cp s3://bucket/file.txt gen/file.txt", "/repo")).toEqual([]);
    expect(shellWrites("aws configure set region eu-west-1", "/repo")).toEqual([]);
    expect(shellWrites("gcloud config set project example", "/repo")).toEqual([]);
    expect(shellWrites("gcloud compute instances list --format=json", "/repo")).toEqual([]);
    expect(shellWrites("az vm list --output json", "/repo")).toEqual([]);
    expect(shellWrites("az storage blob download --container-name c --name file.txt --file gen/file.txt", "/repo")).toEqual([]);
    expect(shellWrites("doctl kubernetes cluster kubeconfig show cluster", "/repo")).toEqual([]);
    expect(shellWrites("hcloud context use production", "/repo")).toEqual([]);
    expect(shellWrites("cdk deploy", "/repo")).toEqual([]);
  });
});
