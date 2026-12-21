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

describe("shellWrites news, RSS and podcast tools", () => {
  it("counts the file a news, RSS or podcast tool writes, as shellWrites is specified to count every file a shell command line writes", () => {
    const cases: [string, string[]][] = [
    ["newsboat -e", []],
    ["newsboat --export-to-opml", []],
    ["newsboat --export-to-opml2", []],
    ["newsboat -x print-unread", []],
    ["newsboat --help", []],
    ["newsboat --version", []],
    ["newsboat", ["/repo"]],
    ["newsboat -r", ["/repo"]],
    ["newsboat -x reload", ["/repo"]],
    ["newsboat -u gen/urls -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["newsboat --cache-file=gen/cache.db --url-file=gen/urls", ["/repo/gen/cache.db"]],
    ["newsboat -i gen/blogroll.opml -u gen/urls", ["/repo/gen/urls"]],
    ["newsboat -i gen/blogroll.opml", ["/repo"]],
    ["newsboat -E gen/read.txt -c gen/cache.db", ["/repo/gen/read.txt"]],
    ["newsboat --export-to-file=gen/read.txt", ["/repo/gen/read.txt"]],
    ["newsboat -I gen/read.txt -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["newsboat -X -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["newsboat --cleanup -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["newsbeuter -e", []],
    ["newsbeuter -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["newsbeuter", ["/repo"]],
    ["snownews", ["/repo"]],
    ["snownews -u gen/urls", ["/repo"]],
    ["snownews --help", []],
    ["canto fetch", ["/repo"]],
    ["canto list", []],
    ["canto add https://example.com/feed", ["/repo"]],
    ["canto-curses", ["/repo"]],
    ["canto-curses --help", []],
    ["canto-remote add https://example.com/feed", ["/repo"]],
    ["canto-remote list", []],
    ["newsraft", ["/repo"]],
    ["newsraft -e", []],
    ["newsraft --export", []],
    ["newsraft -d gen/newsraft.db", ["/repo/gen/newsraft.db"]],
    ["newsraft -f gen/feeds -c gen/config", ["/repo"]],
    ["nom", ["/repo"]],
    ["nom --help", []],
    ["rawdog update", ["/repo"]],
    ["rawdog write", ["/repo"]],
    ["rawdog write -o gen/index.html", ["/repo/gen/index.html"]],
    ["rawdog --help", []],
    ["rss2email run", ["/repo"]],
    ["rss2email list", []],
    ["rss2email add blog https://example.com/feed", ["/repo"]],
    ["r2e run", ["/repo"]],
    ["r2e list", []],
    ["r2e delete blog", ["/repo"]],
    ["feed2imap -c gen/feed2imap.yml", ["/repo"]],
    ["feed2imap --help", []],
    ["feed2exec -c gen/feed2exec.ini", ["/repo"]],
    ["sfeed_update", ["/repo"]],
    ["sfeed-update", ["/repo"]],
    ["sfeed_curses gen/feeds", ["/repo"]],
    ["sfeed-curses gen/feeds", ["/repo"]],
    ["sfeed gen/feed.tsv", []],
    ["sfeed_plain gen/feed.tsv", []],
    ["sfeed_html gen/feed.tsv", []],
    ["sfeed_json gen/feed.tsv", []],
    ["sfeed_atom gen/feed.tsv", []],
    ["sfeed_mbox gen/feed.tsv", []],
    ["sfeed_frames gen/feed.tsv", []],
    ["sfeed_opml_import gen/feed.tsv", []],
    ["sfeed_opml_export gen/feed.tsv", []],
    ["rsstail -u https://example.com/feed", []],
    ["rsstail -n 5 -u https://example.com/feed", []],
    ["rssguard", ["/repo"]],
    ["rssguard --data-dir gen/rssguard", ["/repo/gen/rssguard"]],
    ["RSSGuard --user-data-dir gen/rssguard", ["/repo/gen/rssguard"]],
    ["liferea", ["/repo"]],
    ["liferea -e gen/feeds.opml", ["/repo/gen/feeds.opml"]],
    ["liferea -i gen/feeds.opml", ["/repo"]],
    ["liferea -a https://example.com/feed", ["/repo"]],
    ["akregator", ["/repo"]],
    ["akregator -e gen/feeds.opml", ["/repo/gen/feeds.opml"]],
    ["quiterss", ["/repo"]],
    ["quiterss --db-file gen/feeds.db", ["/repo/gen/feeds.db"]],
    ["QuiteRSS --db-file gen/feeds.db", ["/repo/gen/feeds.db"]],
    ["fluent-reader", ["/repo"]],
    ["feedreader", ["/repo"]],
    ["gfeeds", ["/repo"]],
    ["gnome-feeds", ["/repo"]],
    ["newsflash", ["/repo"]],
    ["straw", ["/repo"]],
    ["yarssr", ["/repo"]],
    ["blam", ["/repo"]],
    ["oregano", ["/repo"]],
    ["rssowl", ["/repo"]],
    ["vienna", ["/repo"]],
    ["netnewswire", ["/repo"]],
    ["newsfire", ["/repo"]],
    ["feeddemon", ["/repo"]],
    ["greatnews", ["/repo"]],
    ["sharpreader", ["/repo"]],
    ["snackr", ["/repo"]],
    ["blogbridge", ["/repo"]],
    ["rssbandit", ["/repo"]],
    ["awasu", ["/repo"]],
    ["fluent-reader --help", []],
    ["miniflux", ["/repo"]],
    ["miniflux -migrate", ["/repo"]],
    ["miniflux -refresh-feeds", ["/repo"]],
    ["miniflux -create-admin", ["/repo"]],
    ["miniflux -c gen/miniflux.conf", ["/repo"]],
    ["miniflux -info", []],
    ["miniflux -version", []],
    ["miniflux -config-dump", []],
    ["miniflux -export-user-feeds alice", []],
    ["miniflux -healthcheck https://example.com/health", []],
    ["yarr", ["/repo"]],
    ["yarr --db gen/yarr.db --addr 127.0.0.1:7070", ["/repo/gen/yarr.db"]],
    ["commafeed", ["/repo"]],
    ["selfoss", ["/repo"]],
    ["wallabag", ["/repo"]],
    ["readeck serve", ["/repo"]],
    ["readeck migrate", ["/repo"]],
    ["readeck export", []],
    ["readeck import -o gen/import.zip", ["/repo/gen/import.zip"]],
    ["readeck --help", []],
    ["shaarli", ["/repo"]],
    ["linkding", ["/repo"]],
    ["karakeep", ["/repo"]],
    ["hoarder", ["/repo"]],
    ["omnivore", ["/repo"]],
    ["rss-bridge", ["/repo"]],
    ["rssbridge", ["/repo"]],
    ["huginn", ["/repo"]],
    ["rsshub", ["/repo"]],
    ["planet gen/config.ini", ["/repo"]],
    ["planet-venus gen/config.ini", ["/repo"]],
    ["castget", ["/repo"]],
    ["castget -l", []],
    ["castget --list", []],
    ["castget -c foobar", ["/repo"]],
    ["castget -C gen/castgetrc foobar", ["/repo"]],
    ["castget --help", []],
    ["podget", ["/repo"]],
    ["podget -l gen/podcasts", ["/repo/gen/podcasts"]],
    ["podget --library gen/podcasts --recent 3", ["/repo/gen/podcasts"]],
    ["podget --create-config gen/podgetrc", ["/repo/gen/podgetrc"]],
    ["podget --import_opml gen/feeds.opml", ["/repo"]],
    ["podget --help", []],
    ["gpodder", ["/repo"]],
    ["gpo update", ["/repo"]],
    ["gpo download", ["/repo"]],
    ["gpo list", []],
    ["hpodder -d gen/podcasts", ["/repo/gen/podcasts"]],
    ["cpod", ["/repo"]],
    ["vocal", ["/repo"]],
    ["gnome-podcasts", ["/repo"]],
    ["kasts", ["/repo"]],
    ["poddr", ["/repo"]],
    ["miro", ["/repo"]],
    ["juice", ["/repo"]],
    ["ipodder", ["/repo"]],
    ["castpodder", ["/repo"]],
    ["penguintv", ["/repo"]],
    ["bashpodder", ["/repo"]],
    ["happyfish", ["/repo"]],
    ["podnova", ["/repo"]],
    ["podracer", ["/repo"]],
    ["tin -r", ["/repo"]],
    ["tin --help", []],
    ["slrn", ["/repo"]],
    ["slrn --create", ["/repo"]],
    ["slrn --spool-dir gen/spool", ["/repo/gen/spool"]],
    ["nn", ["/repo"]],
    ["pan", ["/repo"]],
    ["xrn", ["/repo"]],
    ["knews", ["/repo"]],
    ["leafnode", ["/repo"]],
    ["fetchnews -v", ["/repo"]],
    ["slrnpull gen/spool", ["/repo/gen/spool"]],
    ["slrnpull -d gen/spool", ["/repo/gen/spool"]],
    ["suck -d gen/spool", ["/repo/gen/spool"]],
    ["newsx", ["/repo"]],
    ["innd", ["/repo"]],
    ["ctlinnd reload incoming", ["/repo"]],
    ["rnews", ["/repo"]],
    ["inews -h", ["/repo"]],
    ["postnews", ["/repo"]],
    ["diablo", ["/repo"]],
    ["nntpcache", ["/repo"]],
    ["sudo newsboat -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["timeout 30 newsboat -x reload -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["uvx rss2email run", ["/repo"]],
    ["pnpm exec newsboat -e", []],
    ["./gen/newsboat -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["busybox newsboat -c gen/cache.db", ["/repo/gen/cache.db"]],
    ["newsboat -E -", []],
    ["newsboat -E https://example.com/read.txt", []],
    ["podget -l $HOME/podcasts", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
