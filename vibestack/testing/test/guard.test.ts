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


describe("shellWrites ssh-keygen", () => {
  it("counts the files ssh-keygen writes", () => {
    expect(shellWrites("ssh-keygen -t ed25519 -f gen/id -N ''", "/repo")).toEqual(["/repo/gen/id", "/repo/gen/id.pub"]);
    expect(shellWrites("ssh-keygen -t ed25519 -fgen/id -N ''", "/repo")).toEqual(["/repo/gen/id", "/repo/gen/id.pub"]);
    expect(shellWrites("ssh-keygen -qf gen/id -N ''", "/repo")).toEqual(["/repo/gen/id", "/repo/gen/id.pub"]);
    expect(shellWrites("ssh-keygen -t rsa -b 4096 -C comment -f gen/id", "/repo")).toEqual(["/repo/gen/id", "/repo/gen/id.pub"]);
    expect(shellWrites("ssh-keygen -p -f gen/id -P old -N new", "/repo")).toEqual(["/repo/gen/id"]);
    expect(shellWrites("ssh-keygen -c -f gen/id -C newcomment", "/repo")).toEqual(["/repo/gen/id", "/repo/gen/id.pub"]);
    expect(shellWrites("ssh-keygen -H -f gen/known_hosts", "/repo")).toEqual(["/repo/gen/known_hosts", "/repo/gen/known_hosts.old"]);
    expect(shellWrites("ssh-keygen -R example.com -f gen/known_hosts", "/repo")).toEqual(["/repo/gen/known_hosts", "/repo/gen/known_hosts.old"]);
    expect(shellWrites("ssh-keygen -k -f gen/revoked.krl user.pub", "/repo")).toEqual(["/repo/gen/revoked.krl"]);
    expect(shellWrites("ssh-keygen -A -f gen/prefix", "/repo")).toEqual(["/repo/gen/prefix"]);
    expect(shellWrites("ssh-keygen -s ca -I id1 -n alice -V -5w:+52w gen/user.pub", "/repo")).toEqual(["/repo/gen/user-cert.pub"]);
    expect(shellWrites("ssh-keygen -s ca -I id1 -n alice gen/user gen/other.pub", "/repo")).toEqual(["/repo/gen/user-cert.pub", "/repo/gen/other-cert.pub"]);
    expect(shellWrites("ssh-keygen -Y sign -f id -n file gen/msg.txt", "/repo")).toEqual(["/repo/gen/msg.txt.sig"]);
    expect(shellWrites("ssh-keygen -Y sign -f id -n file a.txt gen/b.txt", "/repo")).toEqual(["/repo/a.txt.sig", "/repo/gen/b.txt.sig"]);
    expect(shellWrites("ssh-keygen -M generate -O bits=3072 gen/moduli.candidates", "/repo")).toEqual(["/repo/gen/moduli.candidates"]);
    expect(shellWrites("ssh-keygen -M screen -f moduli.candidates gen/moduli", "/repo")).toEqual(["/repo/gen/moduli"]);
    expect(shellWrites("cd gen && ssh-keygen -t ed25519 -f id -N ''", "/repo")).toEqual(["/repo/gen/id", "/repo/gen/id.pub"]);
  });

  it("does not count ssh-keygen forms that write no named file", () => {
    expect(shellWrites("ssh-keygen -y -f gen/id", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -l -f gen/id.pub", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -L -f gen/id-cert.pub", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -B -f gen/id", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -e -f gen/id.pub", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -i -f gen/id.pub", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -F example.com -f gen/known_hosts", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -r example.com -f gen/id.pub", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -Q -f gen/revoked.krl user.pub", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -Y verify -f allowed_signers -I alice -n file -s msg.txt.sig", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -Y sign -f id -n file -", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -t ed25519", "/repo")).toEqual([]);
    expect(shellWrites("ssh-keygen -H", "/repo")).toEqual([]);
  });
});
