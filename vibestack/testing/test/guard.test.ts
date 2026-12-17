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

describe("shellWrites stylelint", () => {
  it("counts the report file a stylelint run writes", () => {
    expect(shellWrites("stylelint \"**/*.css\" --output-file gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("stylelint \"**/*.css\" --output-file=spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("stylelint \"**/*.css\" -o test/traces/report.txt", "/repo")).toEqual(["/repo/test/traces/report.txt"]);
    expect(shellWrites("pnpm exec stylelint \"**/*.css\" -o gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("npx stylelint src/app.css --formatter json --output-file=test/traces/report.json", "/repo")).toEqual(["/repo/test/traces/report.json"]);
    expect(shellWrites("cd apps/app && stylelint \"**/*.css\" --output-file ../../gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("stylelint \"**/*.css\" --output-file build/report.txt -o gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("stylelint \"**/*.css\" -ogen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("stylelint --config stylelint.config.js \"**/*.css\" --output-file gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("stylelint \"**/*.css\" --output-file /repo/gen/report.txt", "/elsewhere")).toEqual(["/repo/gen/report.txt"]);
  });
  it("does not count a stylelint run that writes no report file", () => {
    expect(shellWrites("stylelint \"**/*.css\"", "/repo")).toEqual([]);
    expect(shellWrites("stylelint --help --output-file gen/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("stylelint -h -o gen/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("stylelint --version -o gen/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("stylelint \"**/*.css\" -- --output-file gen/report.txt", "/repo")).toEqual([]);
    expect(shellWrites("stylelint \"**/*.css\" --output-file", "/repo")).toEqual([]);
    expect(shellWrites("stylelint \"**/*.css\" --output-file --formatter json", "/repo")).toEqual([]);
    expect(shellWrites("stylelint --ignore-pattern=--output-file \"**/*.css\"", "/repo")).toEqual([]);
    expect(shellWrites("stylelint \"**/*.css\" --fix", "/repo")).toEqual([]);
    expect(shellWrites("stylelint \"**/*.css\" --output-file=", "/repo")).toEqual([]);
  });
});
  });
});
