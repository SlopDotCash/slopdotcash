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

describe("shellWrites netcdf-grib", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("ncks -v temperature in.nc -o gen/out.nc", "/repo")).toEqual(["/repo/gen/out.nc"]);
    expect(shellWrites("ncra a.nc b.nc -o gen/average.nc", "/repo")).toEqual(["/repo/gen/average.nc"]);
    expect(shellWrites("ncea a.nc b.nc -o gen/ensemble.nc", "/repo")).toEqual(["/repo/gen/ensemble.nc"]);
    expect(shellWrites("ncbo a.nc b.nc -o gen/difference.nc", "/repo")).toEqual(["/repo/gen/difference.nc"]);
    expect(shellWrites("ncdiff a.nc b.nc -o gen/difference.nc", "/repo")).toEqual(["/repo/gen/difference.nc"]);
    expect(shellWrites("ncflint a.nc b.nc -o gen/flinted.nc", "/repo")).toEqual(["/repo/gen/flinted.nc"]);
    expect(shellWrites("ncpdq -a lat,lon in.nc -o gen/permuted.nc", "/repo")).toEqual(["/repo/gen/permuted.nc"]);
    expect(shellWrites("ncap2 -s temp=temp-273.15 in.nc -o gen/out.nc", "/repo")).toEqual(["/repo/gen/out.nc"]);
    expect(shellWrites("ncatted -a units,temp,o,c,K in.nc -o gen/out.nc", "/repo")).toEqual(["/repo/gen/out.nc"]);
    expect(shellWrites("ncgen -o gen/out.nc schema.cdl", "/repo")).toEqual(["/repo/gen/out.nc"]);
    expect(shellWrites("wgrib2 forecast.grib2 -grib_out gen/subset.grib2", "/repo")).toEqual(["/repo/gen/subset.grib2"]);
    expect(shellWrites("wgrib2 forecast.grib2 -netcdf gen/forecast.nc", "/repo")).toEqual(["/repo/gen/forecast.nc"]);
    expect(shellWrites("wgrib2 forecast.grib2 -csv gen/forecast.csv", "/repo")).toEqual(["/repo/gen/forecast.csv"]);
    expect(shellWrites("grib_copy forecast.grib gen/copy.grib", "/repo")).toEqual(["/repo/gen/copy.grib"]);
    expect(shellWrites("cd gen && ncks -v temperature ../in.nc -o out.nc", "/repo")).toEqual(["/repo/gen/out.nc"]);
    expect(shellWrites("sudo ncgen -o gen/out.nc schema.cdl", "/repo")).toEqual(["/repo/gen/out.nc"]);
    expect(shellWrites("ncdump -h in.nc", "/repo")).toEqual([]);
    expect(shellWrites("wgrib2 forecast.grib2", "/repo")).toEqual([]);
    expect(shellWrites("ncks in.nc -o -", "/repo")).toEqual([]);
    expect(shellWrites("ncra a.nc -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("ncks in.nc -o https://example.com/out.nc", "/repo")).toEqual([]);
    expect(shellWrites("ncgen -o $OUT schema.cdl", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
