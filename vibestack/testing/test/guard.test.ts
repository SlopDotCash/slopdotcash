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

describe("shellWrites image tools", () => {
  it("counts the image file a container, virtual-machine or disk-image tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["echo x >> gen/f", ["/repo/gen/f"]],
    ["docker build --platform linux/amd64 --output type=local,dest=gen/out .", ["/repo/gen/out"]],
    ["docker buildx build -o type=tar,dest=gen/app.tar -t app .", ["/repo/gen/app.tar"]],
    ["docker build --iidfile gen/image.id -t app .", ["/repo/gen/image.id"]],
    ["docker buildx bake --metadata-file gen/bake.json app", ["/repo/gen/bake.json"]],
    ["docker --context ci build --output type=local,dest=gen/ctx .", ["/repo/gen/ctx"]],
    ["docker -H tcp://127.0.0.1:2375 build --output type=local,dest=gen/host .", ["/repo/gen/host"]],
    ["docker -Htcp://127.0.0.1:2375 build --output type=local,dest=gen/host .", ["/repo/gen/host"]],
    ["docker save -o gen/app.tar app:latest", ["/repo/gen/app.tar"]],
    ["docker image save --output=gen/app.tar app", ["/repo/gen/app.tar"]],
    ["docker export --output gen/rootfs.tar app", ["/repo/gen/rootfs.tar"]],
    ["docker cp app:/etc/hosts gen/hosts", ["/repo/gen/hosts"]],
    ["docker cp gen/hosts app:/etc/hosts", []],
    ["docker run --cidfile gen/app.cid -it alpine sh", ["/repo/gen/app.cid"]],
    ["docker create --name app --cidfile=gen/app.cid alpine", ["/repo/gen/app.cid"]],
    ["docker compose convert -o gen/compose.yaml", ["/repo/gen/compose.yaml"]],
    ["docker build -t app .", []],
    ["docker build --output type=registry -t registry.example/app .", []],
    ["docker save app:latest", []],
    ["docker load -i gen/app.tar", []],
    ["docker pull alpine:latest", []],
    ["docker push registry.example/app:latest", []],
    ["docker images", []],
    ["podman build --iidfile gen/image.id -t app .", ["/repo/gen/image.id"]],
    ["podman save --format oci-archive -o gen/app.tar app", ["/repo/gen/app.tar"]],
    ["podman export -o gen/rootfs.tar app", ["/repo/gen/rootfs.tar"]],
    ["podman cp app:/etc/hosts gen/hosts", ["/repo/gen/hosts"]],
    ["podman run --conmon-pidfile gen/conmon.pid alpine true", ["/repo/gen/conmon.pid"]],
    ["podman kube generate -f gen/app.yaml app", ["/repo/gen/app.yaml"]],
    ["podman login --authfile gen/auth.json registry.example", ["/repo/gen/auth.json"]],
    ["nerdctl build --output type=local,dest=gen/out .", ["/repo/gen/out"]],
    ["nerdctl --namespace ci save -o gen/app.tar app", ["/repo/gen/app.tar"]],
    ["nerdctl image export -o gen/rootfs.tar app", ["/repo/gen/rootfs.tar"]],
    ["buildah bud --iidfile gen/image.id -t app .", ["/repo/gen/image.id"]],
    ["buildah push app oci-archive:gen/app.tar", ["/repo/gen/app.tar"]],
    ["buildah push app docker://registry.example/app", []],
    ["buildah commit app oci:gen/layout:v1", ["/repo/gen/layout"]],
    ["buildctl build --output type=oci,dest=gen/app.tar --local context=.", ["/repo/gen/app.tar"]],
    ["buildctl build --metadata-file gen/build.json --local context=.", ["/repo/gen/build.json"]],
    ["kaniko --context . --destination registry.example/app --tarPath gen/app.tar", ["/repo/gen/app.tar"]],
    ["kaniko --oci-layout-path gen/layout --digest-file gen/digest.txt --destination registry.example/app", ["/repo/gen/layout", "/repo/gen/digest.txt"]],
    ["ko build --tarball gen/app.tar ./cmd/app", ["/repo/gen/app.tar"]],
    ["ko publish --oci-layout-path gen/layout --image-refs gen/refs.txt ./cmd/app", ["/repo/gen/layout", "/repo/gen/refs.txt"]],
    ["skaffold build --file-output gen/build.json", ["/repo/gen/build.json"]],
    ["skaffold render --output gen/rendered.yaml", ["/repo/gen/rendered.yaml"]],
    ["earthly --artifact +build/gen/app ./gen/app", ["/repo/gen/app"]],
    ["earthly +build", []],
    ["crane export alpine:latest gen/rootfs.tar", ["/repo/gen/rootfs.tar"]],
    ["crane pull alpine:latest gen/app.tar", ["/repo/gen/app.tar"]],
    ["crane export alpine:latest -", []],
    ["crane copy alpine:latest registry.example/alpine", []],
    ["skopeo copy docker://alpine docker-archive:gen/app.tar", ["/repo/gen/app.tar"]],
    ["skopeo copy docker://alpine oci:gen/layout:v1", ["/repo/gen/layout"]],
    ["skopeo copy docker://alpine dir:gen/image", ["/repo/gen/image"]],
    ["skopeo copy docker://alpine docker://registry.example/alpine", []],
    ["skopeo sync --src docker --dest dir alpine gen/images", ["/repo/gen/images"]],
    ["skopeo login --authfile gen/auth.json registry.example", ["/repo/gen/auth.json"]],
    ["oras pull registry.example/app:v1 -o gen/artifact", ["/repo/gen/artifact"]],
    ["oras pull registry.example/app:v1", ["/repo"]],
    ["oras manifest fetch registry.example/app:v1 --output gen/manifest.json", ["/repo/gen/manifest.json"]],
    ["oras blob fetch registry.example/app@sha256:abc --output gen/blob.bin", ["/repo/gen/blob.bin"]],
    ["oras push registry.example/app:v1 gen/app.tar", []],
    ["pack buildpack package example/buildpack --format file --output gen/buildpack.tgz", ["/repo/gen/buildpack.tgz"]],
    ["pack build app --builder example/builder", []],
    ["img build -o gen/app.tar -t app .", ["/repo/gen/app.tar"]],
    ["img save -o gen/app.tar app", ["/repo/gen/app.tar"]],
    ["singularity build gen/app.sif app.def", ["/repo/gen/app.sif"]],
    ["apptainer build --sandbox gen/rootfs app.def", ["/repo/gen/rootfs"]],
    ["apptainer pull gen/app.sif library://example/app", ["/repo/gen/app.sif"]],
    ["apptainer pull library://example/app", []],
    ["umoci unpack --image gen/layout:v1 gen/bundle", ["/repo/gen/bundle"]],
    ["umoci repack --image gen/layout:v1 gen/bundle", ["/repo/gen/layout"]],
    ["umoci new --layout gen/layout", ["/repo/gen/layout"]],
    ["qemu-img create -f qcow2 gen/disk.qcow2 10G", ["/repo/gen/disk.qcow2"]],
    ["qemu-img convert -f raw -O qcow2 gen/in.raw gen/out.qcow2", ["/repo/gen/out.qcow2"]],
    ["qemu-img convert -O qcow2 -c gen/in.raw gen/out.qcow2", ["/repo/gen/out.qcow2"]],
    ["qemu-img resize gen/disk.qcow2 +5G", ["/repo/gen/disk.qcow2"]],
    ["qemu-img snapshot -c before gen/disk.qcow2", ["/repo/gen/disk.qcow2"]],
    ["qemu-img snapshot -l gen/disk.qcow2", []],
    ["qemu-img check -r all gen/disk.qcow2", ["/repo/gen/disk.qcow2"]],
    ["qemu-img check gen/disk.qcow2", []],
    ["qemu-img dd if=gen/in.raw of=gen/out.raw bs=1M", ["/repo/gen/out.raw"]],
    ["qemu-img info gen/disk.qcow2", []],
    ["qemu-system-x86_64 -drive file=gen/disk.qcow2,format=qcow2 -m 2048", ["/repo/gen/disk.qcow2"]],
    ["qemu-system-aarch64 -hda gen/disk.img -pidfile gen/qemu.pid", ["/repo/gen/disk.img", "/repo/gen/qemu.pid"]],
    ["qemu-system-x86_64 -drive file=gen/base.qcow2,readonly=on -serial file:gen/serial.log", ["/repo/gen/serial.log"]],
    ["qemu-system-x86_64 -chardev file,path=gen/console.log,id=con -monitor unix:gen/monitor.sock,server", ["/repo/gen/console.log", "/repo/gen/monitor.sock"]],
    ["VBoxManage createhd --filename gen/disk.vdi --size 10240", ["/repo/gen/disk.vdi"]],
    ["VBoxManage createmedium disk --filename gen/disk.vdi --size 10240", ["/repo/gen/disk.vdi"]],
    ["VBoxManage clonehd gen/in.vdi gen/out.vdi", ["/repo/gen/out.vdi"]],
    ["VBoxManage export app --output gen/app.ova", ["/repo/gen/app.ova"]],
    ["VBoxManage modifyhd gen/disk.vdi --resize 20480", ["/repo/gen/disk.vdi"]],
    ["VBoxManage modifyhd gen/disk.vdi --compact", ["/repo/gen/disk.vdi"]],
    ["VBoxManage list vms", []],
    ["vmware-vdiskmanager -c -s 10GB -a lsilogic -t 0 gen/disk.vmdk", ["/repo/gen/disk.vmdk"]],
    ["vmware-vdiskmanager -r gen/in.vmdk -t 0 gen/out.vmdk", ["/repo/gen/out.vmdk"]],
    ["vmware-vdiskmanager -x 20GB gen/disk.vmdk", ["/repo/gen/disk.vmdk"]],
    ["vagrant package --output gen/app.box", ["/repo/gen/app.box"]],
    ["vagrant package", ["/repo/package.box"]],
    ["vagrant up", []],
    ["tart export app gen/app.tart", ["/repo/gen/app.tart"]],
    ["limactl copy guest:/etc/hosts gen/hosts", ["/repo/gen/hosts"]],
    ["mkisofs -o gen/app.iso -V APP gen/root", ["/repo/gen/app.iso"]],
    ["genisoimage -o gen/app.iso gen/root", ["/repo/gen/app.iso"]],
    ["xorriso -outdev gen/app.iso -map gen/root /", ["/repo/gen/app.iso"]],
    ["xorriso -as mkisofs -o gen/app.iso gen/root", ["/repo/gen/app.iso"]],
    ["oscdimg -lAPP gen/root gen/app.iso", ["/repo/gen/app.iso"]],
    ["mksquashfs gen/root gen/app.squashfs -comp xz", ["/repo/gen/app.squashfs"]],
    ["unsquashfs -d gen/root gen/app.squashfs", ["/repo/gen/root"]],
    ["unsquashfs gen/app.squashfs", ["/repo/squashfs-root"]],
    ["unsquashfs -l gen/app.squashfs", []],
    ["mkfs.ext4 -L ROOT gen/disk.img", ["/repo/gen/disk.img"]],
    ["mkfs.ext4 -n gen/disk.img", []],
    ["mke2fs -t ext4 -d gen/root gen/disk.img 1G", ["/repo/gen/disk.img"]],
    ["mkfs.erofs gen/app.erofs gen/root", ["/repo/gen/app.erofs"]],
    ["mkfs.vfat -n BOOT gen/boot.img", ["/repo/gen/boot.img"]],
    ["mkswap -L SWAP gen/swap.img", ["/repo/gen/swap.img"]],
    ["mkcramfs gen/root gen/app.cramfs", ["/repo/gen/app.cramfs"]],
    ["genext2fs -b 8192 -d gen/root gen/disk.img", ["/repo/gen/disk.img"]],
    ["mkfs.jffs2 -r gen/root -o gen/app.jffs2 -e 0x20000", ["/repo/gen/app.jffs2"]],
    ["mkfs.ubifs -r gen/root -m 2048 -e 126976 -c 512 -o gen/app.ubifs", ["/repo/gen/app.ubifs"]],
    ["ubinize -o gen/app.ubi -p 128KiB ubi.cfg", ["/repo/gen/app.ubi"]],
    ["mkimage -A arm -T kernel -d gen/zImage gen/uImage", ["/repo/gen/uImage"]],
    ["mkimage -l gen/uImage", []],
    ["mkbootimg --kernel gen/zImage --ramdisk gen/ramdisk.img -o gen/boot.img", ["/repo/gen/boot.img"]],
    ["dtc -I dts -O dtb -o gen/board.dtb gen/board.dts", ["/repo/gen/board.dtb"]],
    ["simg2img gen/in.simg gen/out.img", ["/repo/gen/out.img"]],
    ["img2simg gen/in.img gen/out.simg", ["/repo/gen/out.simg"]],
    ["avbtool make_vbmeta_image --output gen/vbmeta.img --algorithm SHA256_RSA2048", ["/repo/gen/vbmeta.img"]],
    ["btrfs subvolume snapshot gen/root gen/snapshot", ["/repo/gen/snapshot"]],
    ["btrfs subvolume create -p gen/sub", ["/repo/gen/sub"]],
    ["btrfs filesystem mkfile -s 1G gen/disk.img", ["/repo/gen/disk.img"]],
    ["btrfs send -f gen/stream.btrfs gen/snapshot", ["/repo/gen/stream.btrfs"]],
    ["btrfs receive -f gen/stream.btrfs gen/restored", ["/repo/gen/restored"]],
    ["btrfs image gen/root gen/metadata.img", ["/repo/gen/metadata.img"]],
    ["btrfs check --repair gen/disk.img", ["/repo/gen/disk.img"]],
    ["btrfs check gen/disk.img", []],
    ["cryptsetup luksFormat --type luks2 gen/disk.img", ["/repo/gen/disk.img"]],
    ["cryptsetup luksHeaderBackup gen/disk.img --header-backup-file gen/header.bin", ["/repo/gen/header.bin"]],
    ["cryptsetup open gen/disk.img cryptroot", []],
    ["e2fsck -y gen/disk.img", ["/repo/gen/disk.img"]],
    ["e2fsck -n gen/disk.img", []],
    ["xfs_repair gen/disk.img", ["/repo/gen/disk.img"]],
    ["xfs_repair -n gen/disk.img", []],
    ["fsck.ext4 -y gen/disk.img", ["/repo/gen/disk.img"]],
    ["debugfs -w gen/disk.img", ["/repo/gen/disk.img"]],
    ["debugfs gen/disk.img", []],
    ["dump -0 -f gen/root.dump gen/root", ["/repo/gen/root.dump"]],
    ["restore -rf gen/root.dump", ["/repo"]],
    ["restore -tf gen/root.dump", []],
    ["cpio -o -H newc -F gen/app.cpio", ["/repo/gen/app.cpio"]],
    ["cpio -i -F gen/app.cpio", ["/repo"]],
    ["cpio -t -F gen/app.cpio", []],
    ["pnpm exec docker save -o gen/app.tar app", ["/repo/gen/app.tar"]],
    ["uvx oras pull registry.example/app:v1 -o gen/artifact", ["/repo/gen/artifact"]],
    ["sudo qemu-img create -f qcow2 gen/disk.qcow2 10G", ["/repo/gen/disk.qcow2"]],
    ["go run github.com/google/go-containerregistry/cmd/crane@latest export alpine gen/rootfs.tar", ["/repo/gen/rootfs.tar"]],
    ["pnpm run image", []],
    ["docker save -o $DEST app", []],
    ["docker --version", []],
    ["qemu-img --help", []],
    ["echo docker save -o gen/app.tar app", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
