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

describe("shellWrites sumo-traffic", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("netconvert --osm-files city.osm -o gen/city.net.xml", "/repo")).toEqual(["/repo/gen/city.net.xml"]);
    expect(shellWrites("netconvert --node-files nodes.xml --edge-files edges.xml --output-file=gen/city.net.xml", "/repo")).toEqual(["/repo/gen/city.net.xml"]);
    expect(shellWrites("netgenerate --grid -o gen/grid.net.xml", "/repo")).toEqual(["/repo/gen/grid.net.xml"]);
    expect(shellWrites("duarouter --net-file city.net.xml --route-files trips.xml -o gen/routes.rou.xml", "/repo")).toEqual(["/repo/gen/routes.rou.xml"]);
    expect(shellWrites("duarouter -n city.net.xml -t trips.xml --alternatives-output gen/alt.rou.xml -o gen/routes.rou.xml", "/repo")).toEqual(["/repo/gen/alt.rou.xml", "/repo/gen/routes.rou.xml"]);
    expect(shellWrites("od2trips -n city.net.xml -d matrix.od -o gen/trips.trips.xml", "/repo")).toEqual(["/repo/gen/trips.trips.xml"]);
    expect(shellWrites("polyconvert --net-file city.net.xml --osm-files city.osm -o gen/pois.poly.xml", "/repo")).toEqual(["/repo/gen/pois.poly.xml"]);
    expect(shellWrites("marouter -n city.net.xml -r trips.xml -o gen/routes.rou.xml --summary-output gen/summary.xml", "/repo")).toEqual(["/repo/gen/routes.rou.xml", "/repo/gen/summary.xml"]);
    expect(shellWrites("jtrrouter -n city.net.xml -r flows.xml -o gen/routes.rou.xml", "/repo")).toEqual(["/repo/gen/routes.rou.xml"]);
    expect(shellWrites("activitygen -n city.net.xml -s stats.xml -o gen/trips.trips.xml", "/repo")).toEqual(["/repo/gen/trips.trips.xml"]);
    expect(shellWrites("sumo -c city.sumocfg --tripinfo-output gen/tripinfo.xml --summary-output gen/summary.xml", "/repo")).toEqual(["/repo/gen/tripinfo.xml", "/repo/gen/summary.xml"]);
    expect(shellWrites("sumo -n city.net.xml -r routes.rou.xml --emission-output=gen/emissions.xml --fcd-output gen/fcd.xml", "/repo")).toEqual(["/repo/gen/emissions.xml", "/repo/gen/fcd.xml"]);
    expect(shellWrites("sumo -c city.sumocfg --vehroute-output gen/vehroutes.xml --queue-output gen/queue.xml", "/repo")).toEqual(["/repo/gen/vehroutes.xml", "/repo/gen/queue.xml"]);
    expect(shellWrites("cd gen && netconvert --osm-files ../city.osm -o city.net.xml", "/repo")).toEqual(["/repo/gen/city.net.xml"]);
    expect(shellWrites("sudo duarouter -n city.net.xml -t trips.xml -o gen/routes.rou.xml", "/repo")).toEqual(["/repo/gen/routes.rou.xml"]);
    expect(shellWrites("netconvert --help", "/repo")).toEqual([]);
    expect(shellWrites("sumo --version", "/repo")).toEqual([]);
    expect(shellWrites("netconvert --osm-files city.osm -o -", "/repo")).toEqual([]);
    expect(shellWrites("netconvert --osm-files city.osm -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("duarouter -n city.net.xml -o https://example.com/routes.xml", "/repo")).toEqual([]);
    expect(shellWrites("od2trips -d matrix.od -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("sumo -c city.sumocfg", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
