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

describe("shellWrites gps-track", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("gpsbabel -i gpx -f track.gpx -o kml -F gen/track.kml", "/repo")).toEqual(["/repo/gen/track.kml"]);
    expect(shellWrites("gpsbabel -t -i gpx -f track.gpx -o geojson -F gen/track.geojson", "/repo")).toEqual(["/repo/gen/track.geojson"]);
    expect(shellWrites("gpspipe -r -o gen/track.nmea", "/repo")).toEqual(["/repo/gen/track.nmea"]);
    expect(shellWrites("gpspipe -w -o gen/track.json", "/repo")).toEqual(["/repo/gen/track.json"]);
    expect(shellWrites("cd gen && gpsbabel -i gpx -f ../track.gpx -o kml -F track.kml", "/repo")).toEqual(["/repo/gen/track.kml"]);
    expect(shellWrites("sudo gpspipe -r -o gen/track.nmea", "/repo")).toEqual(["/repo/gen/track.nmea"]);
    expect(shellWrites("gpsbabel --help", "/repo")).toEqual([]);
    expect(shellWrites("gpspipe -r", "/repo")).toEqual([]);
    expect(shellWrites("gpsbabel -i gpx -f track.gpx -o kml -F -", "/repo")).toEqual([]);
    expect(shellWrites("gpspipe -r -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("gpsbabel -i gpx -f track.gpx -o kml -F https://example.com/track.kml", "/repo")).toEqual([]);
    expect(shellWrites("gpspipe -r -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
