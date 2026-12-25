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

describe("fix(guard): count the file a board-game engine or tournament tool writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("cutechess-cli -engine cmd=stockfish -engine cmd=lc0 -pgnout gen/games.pgn", "/repo")).toEqual(["/repo/gen/games.pgn"]);
    expect(shellWrites("cutechess-cli -pgnout gen/games.pgn -rounds 10", "/repo")).toEqual(["/repo/gen/games.pgn"]);
    expect(shellWrites("ordo -p games.pgn -o gen/ratings.txt", "/repo")).toEqual(["/repo/gen/ratings.txt"]);
    expect(shellWrites("ordo -o gen/ratings.txt -p games.pgn", "/repo")).toEqual(["/repo/gen/ratings.txt"]);
    expect(shellWrites("gnugo --mode gtp --outfile gen/game.sgf", "/repo")).toEqual(["/repo/gen/game.sgf"]);
    expect(shellWrites("gnugo --outfile=gen/game.sgf --level 10", "/repo")).toEqual(["/repo/gen/game.sgf"]);
    expect(shellWrites("cd gen && cutechess-cli -pgnout games.pgn -rounds 10", "/repo")).toEqual(["/repo/gen/games.pgn"]);
    expect(shellWrites("sudo ordo -p games.pgn -o gen/ratings.txt", "/repo")).toEqual(["/repo/gen/ratings.txt"]);
    expect(shellWrites("cutechess-cli --help", "/repo")).toEqual([]);
    expect(shellWrites("ordo -p games.pgn -o -", "/repo")).toEqual([]);
    expect(shellWrites("gnugo --outfile /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("cutechess-cli -pgnout https://example.com/games.pgn", "/repo")).toEqual([]);
    expect(shellWrites("ordo -p games.pgn -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("gnugo --mode gtp", "/repo")).toEqual([]);
  });
});
