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

describe("shellWrites container or infrastructure tools", () => {
  it("counts the file a container or infrastructure tool writes", () => {
    expect(shellWrites("docker build --output type=local,dest=gen/out .", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("docker buildx build --output type=tar,dest=gen/image.tar .", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("docker save -o gen/image.tar app:latest", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("docker export -o gen/container.tar app-container", "/repo")).toEqual(["/repo/gen/container.tar"]);
    expect(shellWrites("docker compose config --output gen/compose.yaml", "/repo")).toEqual(["/repo/gen/compose.yaml"]);
    expect(shellWrites("podman save -o gen/image.tar app:latest", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("podman export -o gen/container.tar app-container", "/repo")).toEqual(["/repo/gen/container.tar"]);
    expect(shellWrites("buildah push app:latest oci-archive:gen/image.tar", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("nerdctl save -o gen/image.tar app:latest", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("ctr images export gen/image.tar docker.io/library/app:latest", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("crane pull app:latest gen/image.tar", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("crane export app:latest gen/filesystem.tar", "/repo")).toEqual(["/repo/gen/filesystem.tar"]);
    expect(shellWrites("skopeo copy docker://app:latest oci-archive:gen/image.tar", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("ko publish --tarball gen/image.tar ./cmd/app", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("pack package-buildpack gen/buildpack.cnb --config package.toml", "/repo")).toEqual(["/repo/gen/buildpack.cnb"]);
    expect(shellWrites("skaffold build --file-output gen/artifacts.json", "/repo")).toEqual(["/repo/gen/artifacts.json"]);
    expect(shellWrites("skaffold render --output gen/manifests.yaml", "/repo")).toEqual(["/repo/gen/manifests.yaml"]);
    expect(shellWrites("kind export logs gen/logs", "/repo")).toEqual(["/repo/gen/logs"]);
    expect(shellWrites("minikube image save app:latest gen/image.tar", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("talosctl gen config cluster https://192.0.2.1:6443 --output-dir gen/talos", "/repo")).toEqual(["/repo/gen/talos"]);
    expect(shellWrites("ansible-galaxy collection build --output-path gen/collections", "/repo")).toEqual(["/repo/gen/collections"]);
    expect(shellWrites("ansible-galaxy init --init-path gen/roles myrole", "/repo")).toEqual(["/repo/gen/roles"]);
    expect(shellWrites("vagrant package --output gen/box.box", "/repo")).toEqual(["/repo/gen/box.box"]);
    expect(shellWrites("lxc export instance gen/backup.tar.gz", "/repo")).toEqual(["/repo/gen/backup.tar.gz"]);
    expect(shellWrites("incus image export alias gen/image.tar.gz", "/repo")).toEqual(["/repo/gen/image.tar.gz"]);
    expect(shellWrites("virsh save domain gen/state.save", "/repo")).toEqual(["/repo/gen/state.save"]);
    expect(shellWrites("virsh screenshot domain gen/screen.png", "/repo")).toEqual(["/repo/gen/screen.png"]);
    expect(shellWrites("nix build --out-link gen/result", "/repo")).toEqual(["/repo/gen/result"]);
    expect(shellWrites("flatpak build-bundle gen/app.flatpak org.example.App", "/repo")).toEqual(["/repo/gen/app.flatpak"]);
    expect(shellWrites("snapcraft pack --output gen/app.snap", "/repo")).toEqual(["/repo/gen/app.snap"]);
    expect(shellWrites("snap download app --target-directory=gen/snaps", "/repo")).toEqual(["/repo/gen/snaps"]);
    expect(shellWrites("appimagetool AppDir gen/App.AppImage", "/repo")).toEqual(["/repo/gen/App.AppImage"]);
    expect(shellWrites("kpt pkg get https://example.com/package gen/package", "/repo")).toEqual(["/repo/gen/package"]);
    expect(shellWrites("sudo docker save -o gen/image.tar app:latest", "/repo")).toEqual(["/repo/gen/image.tar"]);
    expect(shellWrites("cd gen && podman save -o image.tar app:latest", "/repo")).toEqual(["/repo/gen/image.tar"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("docker build -t app .", "/repo")).toEqual([]);
    expect(shellWrites("docker compose up -d", "/repo")).toEqual([]);
    expect(shellWrites("podman build -t app .", "/repo")).toEqual([]);
    expect(shellWrites("kubectl get pods -o yaml", "/repo")).toEqual([]);
    expect(shellWrites("crane copy app:latest registry.example.com/app:latest", "/repo")).toEqual([]);
    expect(shellWrites("skopeo inspect docker://app:latest", "/repo")).toEqual([]);
    expect(shellWrites("vagrant up", "/repo")).toEqual([]);
    expect(shellWrites("nix profile install nixpkgs#hello", "/repo")).toEqual([]);
  });
});
