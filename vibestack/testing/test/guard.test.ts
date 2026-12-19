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

describe("output tools", () => {
  const root = new URL("../../..", import.meta.url).pathname.replace(/\/$/, "");
  const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;

  it("counts every output tool's named result as a write, past its value options and subcommand", () => {
    const writes: [string, string[]][] = [
      ["curl -o spec/lock.json https://example.com/x.json", [`${root}/spec/lock.json`]],
      ["curl --output-dir spec -o lock.json https://example.com/x", [`${root}/spec/lock.json`]],
      ["wget -P spec https://example.com/lock.json", [`${root}/spec/lock.json`]],
      ["wget -o log.txt https://example.com/x.json", [`${root}/log.txt`, `${root}/x.json`]],
      ["aria2c -d spec -o lock.json https://example.com/x", [`${root}/spec/lock.json`]],
      ["yt-dlp -o spec/lock.json https://example.com/v", [`${root}/spec/lock.json`]],
      ["gallery-dl -d .spec-cache https://example.com/g", [`${root}/.spec-cache`]],
      ["tar -czf spec/lock.json src", [`${root}/spec/lock.json`]],
      ["tar cf test/traces/run1.json src", [`${root}/test/traces/run1.json`]],
      ["tar -xf bundle.tar -C test/traces", [`${root}/test/traces`]],
      ["zip -r spec/lock.json src", [`${root}/spec/lock.json`]],
      ["unzip bundle.zip -d .spec-cache", [`${root}/.spec-cache`]],
      ["7z a spec/lock.json src", [`${root}/spec/lock.json`]],
      ["7z x bundle.7z -o.spec-cache", [`${root}/.spec-cache`]],
      ["jar cfe spec/lock.json Main -C classes .", [`${root}/spec/lock.json`]],
      ["gunzip spec/lock.json.gz", [`${root}/spec/lock.json`]],
      ["gzip -S .json spec/lock", [`${root}/spec/lock.json`]],
      ["zstd -o spec/lock.json in.json", [`${root}/spec/lock.json`]],
      ["lz4 in.json spec/lock.json", [`${root}/spec/lock.json`]],
      ["gcc -O2 -o spec/lock.json main.c", [`${root}/spec/lock.json`]],
      ["gcc -MF spec/lock.json -c main.c", [`${root}/spec/lock.json`]],
      ["curl -A --help -o spec/lock.json https://example.com/x", [`${root}/spec/lock.json`]],
      ["wget --header --spider -O spec/lock.json https://example.com/x", [`${root}/spec/lock.json`]],
      ["gcc -Dfoo -o spec/lock.json main.c", [`${root}/spec/lock.json`]],
      ["gcc -Wno-unused -Iinclude -std=c++17 -o spec/lock.json main.c", [`${root}/spec/lock.json`]],
      ["go -C spec build -o lock.json ./...", [`${root}/spec/lock.json`]],
      ["tsc --outDir .spec-cache", [`${root}/.spec-cache`]],
      ["esbuild main.ts --outfile=spec/lock.json", [`${root}/spec/lock.json`]],
      ["webpack --output-path spec --output-filename lock.json", [`${root}/spec/lock.json`]],
      ["vite build --outDir .spec-cache", [`${root}/.spec-cache`]],
      ["cargo +nightly build --target-dir .spec-cache", [`${root}/.spec-cache`]],
      ["protoc --descriptor_set_out=spec/lock.json x.proto", [`${root}/spec/lock.json`]],
      ["mockgen -source in.go -destination spec/lock.json", [`${root}/spec/lock.json`]],
      ["pandoc in.md -o spec/lock.json", [`${root}/spec/lock.json`]],
      ["dot -Tpng -o spec/lock.json in.dot", [`${root}/spec/lock.json`]],
      ["sort -o spec/lock.json in.txt", [`${root}/spec/lock.json`]],
      ["patch -d spec -o lock.json in.txt fix.patch", [`${root}/spec/lock.json`]],
      ["openssl req -keyout key.pem -out spec/lock.json", [`${root}/key.pem`, `${root}/spec/lock.json`]],
      ["ssh-keygen -t ed25519 -f spec/lock.json", [`${root}/spec/lock.json`]],
      ["pg_dump -f spec/lock.json db", [`${root}/spec/lock.json`]],
      ["docker --context prod save -o spec/lock.json image", [`${root}/spec/lock.json`]],
      ["helm package chart -d .spec-cache", [`${root}/.spec-cache`]],
      ["terraform -chdir=spec plan -out=lock.json", [`${root}/spec/lock.json`]],
      ["pulumi stack export --file spec/lock.json", [`${root}/spec/lock.json`]],
      ["git -C spec archive -o lock.json HEAD", [`${root}/spec/lock.json`]],
      ["git bundle create spec/lock.json HEAD", [`${root}/spec/lock.json`]],
      ["npm pack --pack-destination .spec-cache", [`${root}/.spec-cache`]],
      ["yarn pack -f spec/lock.json", [`${root}/spec/lock.json`]],
    ];
    for (const [command, expected] of writes) expect(shellWrites(command, root)).toEqual(expected);
    expect(kind("curl -o spec/lock.json https://example.com/x")).toBe("deny");
    expect(kind("curl -A --help -o spec/lock.json https://example.com/x")).toBe("deny");
    expect(kind("tar cf test/traces/run1.json src")).toBe("ask");
    expect(kind("cd spec && wget https://example.com/lock.json")).toBe("deny");
    expect(kind("cd test/traces && unzip ../bundle.zip")).toBe("ask");
  });

  it("counts nothing for an output tool that only prints, lists, tests or dry-runs", () => {
    for (const command of [
      "curl https://example.com/x.json", "curl -o - https://example.com/x",
      "wget --spider https://example.com/lock.json", "wget -O - https://example.com/x",
      "aria2c --dry-run https://example.com/x", "yt-dlp -o '%(title)s.%(ext)s' https://example.com/v",
      "yt-dlp --simulate -o spec/lock.json https://example.com/v",
      "gallery-dl --simulate -d .spec-cache https://example.com/g",
      "tar -tf bundle.tar", "tar tf bundle.tar", "tar -c src", "zip -T bundle.zip",
      "unzip -l bundle.zip", "unzip -p bundle.zip", "7z l bundle.7z", "7z x -so bundle.7z",
      "unrar t bundle.rar", "cabextract -l bundle.cab", "jar tf bundle.jar",
      "gzip -c in.json", "gzip -t in.json.gz", "gzip -l in.json.gz", "zstd -t in.json.zst",
      "gcc -fsyntax-only main.c", "gcc -fsyntax-only -o spec/lock.json main.c",
      "gcc -Dfoo main.c", "gcc -Wno-unused main.c", "gcc -std=c++17 -c main.c", "tsc --noEmit --outDir .spec-cache", "vite dev --outDir .spec-cache",
      "deno run main.ts", "bun run main.ts", "cargo run", "webpack --output-filename bundle.js",
      "flac -t in.flac", "patch --dry-run -o spec/lock.json in.txt fix.patch",
      "ssh-keygen -y -f key.pem", "docker load -i image.tar", "helm lint chart",
      "helm template chart -o yaml", "kubectl get pods -o json",
      "terraform apply plan.tfplan", "pulumi stack import --file state.json",
      "ansible-vault view secrets.yml", "git bundle verify bundle.git",
      "npm pack --dry-run --pack-destination .spec-cache", "curl --help",
      "curl -o src/ok.json https://example.com/x",
    ]) expect(kind(command)).toBe("allow");
  });
});
