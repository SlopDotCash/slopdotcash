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

describe("shellWrites mail, calendar, contacts and chat tools (AGENTS.md, \"Pull request spec alignment\")", () => {
  it("counts the file a mail, calendar, contacts or chat tool writes", () => {
    const cases: [string, string[]][] = [
    ["mbsync -a", ["/repo"]],
    ["mbsync --list", []],
    ["mbsync -c gen/mbsyncrc work", ["/repo"]],
    ["mbsync --help", []],
    ["offlineimap -a work", ["/repo"]],
    ["offlineimap --dry-run", []],
    ["offlineimap -l gen/offline.log", ["/repo/gen/offline.log"]],
    ["getmail -r gen/getmailrc", ["/repo"]],
    ["getmail --getmaildir gen/getmail", ["/repo/gen/getmail"]],
    ["getmail --dump", []],
    ["fetchmail -f gen/fetchmailrc", ["/repo"]],
    ["fetchmail --check", []],
    ["fetchmail --idfile gen/fetchmail.id", ["/repo/gen/fetchmail.id"]],
    ["imapsync --host1 imap.example.com --user1 a --host2 imap2.example.com --user2 b", ["/repo/LOG_imapsync"]],
    ["imapsync --logfile gen/imapsync.log --host1 h --host2 h2", ["/repo/gen/imapsync.log"]],
    ["imapsync --dry --host1 h --host2 h2", []],
    ["imapfilter -c gen/imapfilter.lua", ["/repo"]],
    ["imapfilter -n -c gen/imapfilter.lua", []],
    ["gmi sync", ["/repo"]],
    ["gmi init gen/mail", ["/repo/gen/mail"]],
    ["gmi -C gen/mail pull", ["/repo/gen/mail"]],
    ["gmi search tag:inbox", []],
    ["notmuch new", ["/repo"]],
    ["notmuch dump --output=gen/tags.dump", ["/repo/gen/tags.dump"]],
    ["notmuch dump", []],
    ["notmuch search tag:inbox", []],
    ["notmuch tag +work -- tag:inbox", ["/repo"]],
    ["notmuch config get database.path", []],
    ["mu index --maildir=gen/mail", ["/repo/gen/mail"]],
    ["mu extract gen/msg.eml --target-dir gen/out", ["/repo/gen/out"]],
    ["mu find subject:hello", []],
    ["mu mkdir gen/mail/Archive", ["/repo/gen/mail/Archive"]],
    ["mu init --muhome gen/mu", ["/repo/gen/mu"]],
    ["afew --tag --new", ["/repo"]],
    ["afew --move-mails", ["/repo"]],
    ["afew", []],
    ["doveadm backup -u user maildir:gen/backup", ["/repo/gen/backup"]],
    ["doveadm backup -u user remote:host.example.com", []],
    ["doveadm export -u user gen/export all", ["/repo/gen/export"]],
    ["doveadm search -u user all", []],
    ["doveadm expunge -u user mailbox Trash all", ["/repo"]],
    ["sievec gen/rules.sieve gen/rules.svbin", ["/repo/gen/rules.svbin"]],
    ["sievec -d gen/rules.sieve", []],
    ["sieve-filter -u user gen/rules.sieve", ["/repo"]],
    ["maildirmake gen/Maildir", ["/repo/gen/Maildir"]],
    ["maildirmake -f Archive gen/Maildir", ["/repo/gen/Maildir"]],
    ["procmail gen/procmailrc", ["/repo"]],
    ["maildrop gen/mailfilter", ["/repo"]],
    ["fdm -f gen/fdm.conf fetch", ["/repo"]],
    ["fdm -n fetch", []],
    ["fdm --list", []],
    ["msmtp --logfile gen/msmtp.log user@example.com", ["/repo/gen/msmtp.log"]],
    ["msmtp user@example.com", []],
    ["msmtp --serverinfo", []],
    ["msmtpq -r", ["/repo"]],
    ["msmtpq -l", []],
    ["postmap gen/aliases", ["/repo/gen/aliases.db"]],
    ["postmap hash:gen/transport", ["/repo/gen/transport.db"]],
    ["postmap -q user gen/aliases", []],
    ["postalias gen/aliases", ["/repo/gen/aliases.db"]],
    ["postalias -s gen/aliases", []],
    ["newaliases", ["/repo"]],
    ["postsuper -d ALL", ["/repo"]],
    ["postsuper -s", []],
    ["postqueue -f", ["/repo"]],
    ["postqueue -p", []],
    ["neomutt -f gen/mailbox", ["/repo/gen/mailbox"]],
    ["neomutt -s hello user@example.com", []],
    ["neomutt -l gen/neomutt.log -f gen/mailbox", ["/repo/gen/mailbox", "/repo/gen/neomutt.log"]],
    ["mutt -f gen/mailbox", ["/repo/gen/mailbox"]],
    ["mutt -a gen/report.pdf -s report user@example.com", []],
    ["aerc -C gen/aerc", ["/repo/gen/aerc"]],
    ["aerc", []],
    ["himalaya message export 42 --path gen/msg.eml", ["/repo/gen/msg.eml"]],
    ["himalaya message save 42 --path gen/msg.eml", ["/repo/gen/msg.eml"]],
    ["himalaya attachment download 42 --dir gen/downloads", ["/repo/gen/downloads"]],
    ["himalaya message send --to user@example.com", []],
    ["himalaya envelope list", []],
    ["himalaya account configure --config gen/himalaya.toml", ["/repo/gen/himalaya.toml"]],
    ["alot -c gen/alotrc", ["/repo/gen/alotrc"]],
    ["alot", []],
    ["astroid -c gen/astroid", ["/repo/gen/astroid"]],
    ["astroid", []],
    ["sup -o gen/sup", ["/repo/gen/sup"]],
    ["sup --list-hooks", []],
    ["meli -c gen/meli.toml", ["/repo/gen/meli.toml"]],
    ["meli", ["/repo"]],
    ["alpine -p gen/pinerc", ["/repo/gen/pinerc"]],
    ["alpine -f gen/mailbox", ["/repo/gen/mailbox"]],
    ["alpine -l", []],
    ["pine -p gen/pinerc", ["/repo/gen/pinerc"]],
    ["elm -f gen/mailbox", ["/repo/gen/mailbox"]],
    ["elm -s hello user@example.com", []],
    ["mailx -f gen/mailbox", ["/repo/gen/mailbox"]],
    ["mailx -s hello user@example.com", []],
    ["mailx -H", []],
    ["s-nail -f gen/mailbox", ["/repo/gen/mailbox"]],
    ["heirloom-mailx -f gen/mailbox", ["/repo/gen/mailbox"]],
    ["cone -C gen/cone", ["/repo/gen/cone"]],
    ["claws-mail --config-dir gen/claws", ["/repo/gen/claws"]],
    ["claws-mail --receive-all", ["/repo"]],
    ["sylpheed --config-dir gen/sylpheed", ["/repo/gen/sylpheed"]],
    ["thunderbird --profile gen/profile", ["/repo/gen/profile"]],
    ["thunderbird -P default", []],
    ["inc +inbox", ["/repo"]],
    ["inc -file gen/spool", ["/repo/gen/spool"]],
    ["comp -draftfolder gen/drafts", ["/repo/gen/drafts"]],
    ["repl -file gen/draft", ["/repo/gen/draft"]],
    ["forw -draftfolder gen/drafts", ["/repo/gen/drafts"]],
    ["dist -file gen/draft", ["/repo/gen/draft"]],
    ["refile +archive 1 2", ["/repo"]],
    ["rmm 1", ["/repo"]],
    ["mark -add -sequence flagged 1", ["/repo"]],
    ["sortm +inbox", ["/repo"]],
    ["packf -file gen/archive.mbox", ["/repo/gen/archive.mbox"]],
    ["packf", ["/repo/msgbox"]],
    ["burst 1", ["/repo"]],
    ["anno -component X-Note -text hello 1", ["/repo"]],
    ["folder +archive -create", ["/repo"]],
    ["folder +inbox", []],
    ["vdirsyncer sync", ["/repo"]],
    ["vdirsyncer discover", ["/repo"]],
    ["vdirsyncer showconfig", []],
    ["khal new tomorrow 10:00 meeting", ["/repo"]],
    ["khal import gen/calendar.ics", ["/repo"]],
    ["khal list", []],
    ["ikhal", ["/repo"]],
    ["khard new", ["/repo"]],
    ["khard modify alice", ["/repo"]],
    ["khard list", []],
    ["khard export alice", []],
    ["calcurse -D gen/calcurse", ["/repo/gen/calcurse"]],
    ["calcurse -i gen/calendar.ics", ["/repo"]],
    ["calcurse -a", []],
    ["calcurse", []],
    ["todo new buy milk", ["/repo"]],
    ["todo done 1", ["/repo"]],
    ["todo list", []],
    ["task add buy milk", ["/repo"]],
    ["task rc.data.location=gen/taskdata add buy milk", ["/repo/gen/taskdata"]],
    ["task list", []],
    ["task 1 done", ["/repo"]],
    ["task export", []],
    ["timew start work", ["/repo"]],
    ["timew summary", []],
    ["timew stop", ["/repo"]],
    ["dstask add buy milk", ["/repo"]],
    ["dstask next", []],
    ["jrnl bought milk", ["/repo"]],
    ["jrnl --export gen/journal.md", ["/repo/gen/journal.md"]],
    ["jrnl --list", []],
    ["jrnl --import gen/journal.txt", ["/repo"]],
    ["buku --add https://example.com", ["/repo"]],
    ["buku --export gen/bookmarks.html", ["/repo/gen/bookmarks.html"]],
    ["buku --db gen/buku.db --add https://example.com", ["/repo/gen/buku.db"]],
    ["buku -p", []],
    ["anki -b gen/anki", ["/repo/gen/anki"]],
    ["anki", []],
    ["mnemosyne --datadir gen/mnemosyne", ["/repo/gen/mnemosyne"]],
    ["mnemosyne", []],
    ["joplin import gen/notes.enex", ["/repo"]],
    ["joplin export gen/notes", ["/repo/gen/notes"]],
    ["joplin ls", []],
    ["joplin --profile gen/joplin sync", ["/repo/gen/joplin"]],
    ["abook --datafile gen/addressbook", ["/repo/gen/addressbook"]],
    ["abook --mutt-query alice", []],
    ["abook --convert --informat vcard --infile gen/contacts.vcf --outfile gen/contacts.abook", ["/repo/gen/contacts.abook"]],
    ["when --calendar gen/calendar --edit", ["/repo/gen/calendar"]],
    ["when --edit", ["/repo"]],
    ["when", []],
    ["pal -f gen/pal", ["/repo/gen/pal"]],
    ["pal", []],
    ["gcalcli add --title meeting", ["/repo"]],
    ["gcalcli agenda", []],
    ["weechat -d gen/weechat", ["/repo/gen/weechat"]],
    ["weechat", []],
    ["irssi --home gen/irssi", ["/repo/gen/irssi"]],
    ["irssi -c irc.example.com", []],
    ["profanity -c gen/profanityrc", ["/repo/gen/profanityrc"]],
    ["profanity", ["/repo"]],
    ["hexchat -d gen/hexchat", ["/repo/gen/hexchat"]],
    ["hexchat", []],
    ["pidgin -c gen/pidgin", ["/repo/gen/pidgin"]],
    ["finch -c gen/finch", ["/repo/gen/finch"]],
    ["bitlbee -d gen/bitlbee", ["/repo/gen/bitlbee"]],
    ["bitlbee -c gen/bitlbee.conf", []],
    ["mcabber -f gen/mcabberrc", ["/repo"]],
    ["centerim -c gen/centerim", ["/repo/gen/centerim"]],
    ["centerim5 -c gen/centerim5", ["/repo/gen/centerim5"]],
    ["poezio -d gen/poezio", ["/repo/gen/poezio"]],
    ["gajim -c gen/gajim", ["/repo/gen/gajim"]],
    ["gajim", []],
    ["gomuks -c gen/gomuks.yaml", ["/repo/gen/gomuks.yaml"]],
    ["nheko -c gen/nheko", ["/repo/gen/nheko"]],
    ["nheko", []],
    ["signal-cli --data-dir gen/signal -a +15551234567 receive", ["/repo/gen/signal"]],
    ["signal-cli -a +15551234567 receive", ["/repo"]],
    ["signal-cli -a +15551234567 send -m hello +15557654321", []],
    ["signal-cli listAccounts", []],
    ["signal-cli --config gen/signal register", ["/repo/gen/signal"]],
    ["matrix-commander --store gen/matrix --credentials gen/credentials.json --listen", ["/repo/gen/matrix", "/repo/gen/credentials.json"]],
    ["matrix-commander --send -m hello", []],
    ["toot login", ["/repo"]],
    ["toot post hello", []],
    ["toot whoami", []],
    ["tut -c gen/tut.toml", ["/repo/gen/tut.toml"]],
    ["znc -d gen/znc", ["/repo/gen/znc"]],
    ["znc --makeconf", ["/repo"]],
    ["quasselcore --configdir gen/quassel", ["/repo/gen/quassel"]],
    ["quasselcore --logfile gen/quassel.log", ["/repo/gen/quassel.log"]],
    ["thelounge start --home gen/thelounge", ["/repo/gen/thelounge"]],
    ["thelounge list", []],
    ["ergo initdb --conf gen/ergo.yaml", ["/repo"]],
    ["ergo genpasswd", []],
    ["ergo mkcerts --conf gen/ergo.yaml", ["/repo"]],
    ["soju -config gen/soju.conf", ["/repo"]],
    ["mumble -config gen/mumble.ini", ["/repo/gen/mumble.ini"]],
    ["murmur -ini gen/murmur.ini", ["/repo"]],
    ["telegram-cli -L gen/telegram.log", ["/repo/gen/telegram.log"]],
    ["discordo -config gen/discordo.toml", ["/repo/gen/discordo.toml"]],
    ["matterhorn -c gen/matterhorn.ini", ["/repo/gen/matterhorn.ini"]],
    ["iamb -c gen/iamb.toml", ["/repo/gen/iamb.toml"]],
    ["mbsync -a > gen/sync.log", ["/repo/gen/sync.log", "/repo"]],
    ["tee gen/copy.txt", ["/repo/gen/copy.txt"]],
    ["sed -i s/old/new/ gen/file.txt", ["/repo/s/old/new", "/repo/gen/file.txt"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
