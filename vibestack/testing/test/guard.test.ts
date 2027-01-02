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

describe("shellWrites dotfiles, shell-configuration or home-configuration tools", () => {
  it("counts the file a dotfiles, shell-configuration or home-configuration tool writes", () => {
    expect(shellWrites("stow -t gen/home zsh", "/repo")).toEqual(["/repo/gen/home"]);
    expect(shellWrites("stow --target=gen/home --dir=dotfiles git", "/repo")).toEqual(["/repo/gen/home"]);
    expect(shellWrites("git config --file gen/gitconfig user.name Ajuk", "/repo")).toEqual(["/repo/gen/gitconfig"]);
    expect(shellWrites("starship preset nerd-font-symbols -o gen/starship.toml", "/repo")).toEqual(["/repo/gen/starship.toml"]);
    expect(shellWrites("chezmoi archive --output gen/dotfiles.tar", "/repo")).toEqual(["/repo/gen/dotfiles.tar"]);
    expect(shellWrites("yadm archive --output gen/dotfiles.tar HEAD", "/repo")).toEqual(["/repo/gen/dotfiles.tar"]);
    expect(shellWrites("plutil -convert xml1 -o gen/prefs.plist prefs.plist", "/repo")).toEqual(["/repo/gen/prefs.plist"]);
    expect(shellWrites("defaults export com.example.app gen/prefs.plist", "/repo")).toEqual(["/repo/gen/prefs.plist"]);
    expect(shellWrites("kwriteconfig6 --file gen/kdeglobals --group General --key ColorScheme Breeze", "/repo")).toEqual(["/repo/gen/kdeglobals"]);
    expect(shellWrites("reg export HKCU\\Software\\App gen/app.reg /y", "/repo")).toEqual(["/repo/gen/app.reg"]);
    expect(shellWrites("secedit /export /cfg:gen/security.inf", "/repo")).toEqual(["/repo/gen/security.inf"]);
    expect(shellWrites("auditpol /backup /file:gen/audit.csv", "/repo")).toEqual(["/repo/gen/audit.csv"]);
    expect(shellWrites("history -w gen/bash_history", "/repo")).toEqual(["/repo/gen/bash_history"]);
    expect(shellWrites("fc -W gen/zsh_history", "/repo")).toEqual(["/repo/gen/zsh_history"]);
    expect(shellWrites("compinit -d gen/zcompdump", "/repo")).toEqual(["/repo/gen/zcompdump"]);
    expect(shellWrites("zcompile gen/functions.zwc functions", "/repo")).toEqual(["/repo/gen/functions.zwc"]);
    expect(shellWrites("localedef -i en_US -f UTF-8 gen/locale/en_US", "/repo")).toEqual(["/repo/gen/locale/en_US"]);
    expect(shellWrites("sudo stow -t gen/home zsh", "/repo")).toEqual(["/repo/gen/home"]);
    expect(shellWrites("cd gen && starship preset plain-text-symbols -o starship.toml", "/repo")).toEqual(["/repo/gen/starship.toml"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("yadm clone https://example.com/dotfiles.git", "/repo")).toEqual([]);
    expect(shellWrites("dotbot -c install.conf.yaml", "/repo")).toEqual([]);
    expect(shellWrites("mackup backup", "/repo")).toEqual([]);
    expect(shellWrites("git config --global user.name Ajuk", "/repo")).toEqual([]);
    expect(shellWrites("starship init bash", "/repo")).toEqual([]);
    expect(shellWrites("chezmoi apply", "/repo")).toEqual([]);
    expect(shellWrites("defaults read com.example.app", "/repo")).toEqual([]);
  });
});
