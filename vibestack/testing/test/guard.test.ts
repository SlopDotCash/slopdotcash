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

// Option spellings follow the tools' own documentation: xgettext -o with a
// messages.po default and msginit's <language>.po, msgmerge -U in place and
// msgfmt -o with a messages.mo default (https://po-file.com/blog/gnu-gettext-utilities-reference,
// https://po-file.com/blog/convert-po-to-mo-msgfmt), pybabel extract/init/update/compile
// with <dir>/<locale>/LC_MESSAGES/<domain> defaults (https://babel.pocoo.org/en/latest/cmdline.html),
// Django makemessages/compilemessages writing locale/<language>/LC_MESSAGES
// (https://poeditor.com/blog/django-i18n/), FormatJS extract/compile --out-file
// (https://formatjs.github.io/docs/tooling/cli/), Translate Toolkit converters taking
// <input> <output> operands or -o (https://docs.translatehouse.org/projects/translate-toolkit/en/latest/commands/xliff2po.html),
// and po4a-translate -m/-p/-l with -l the localized output
// (https://manpages.debian.org/unstable/po4a/po4a-translate.1p.en.html).
describe("shellWrites localization and translation tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a localization or translation tool writes", () => {
    const cases: [string, string[]][] = [
    ["xgettext -k_ -o gen/messages.pot src/app.c", ["/repo/gen/messages.pot"]],
    ["xgettext src/app.c", ["/repo/messages.po"]],
    ["xgettext -d app -p gen/po src/app.c", ["/repo/gen/po/app.po"]],
    ["xgettext -o - src/app.c", []],
    ["xgettext --keyword=_ --add-comments=TRANSLATORS -o gen/messages.pot src/app.c", ["/repo/gen/messages.pot"]],
    ["xgettext -c src/app.c", ["/repo/messages.po"]],
    ["msginit -i gen/messages.pot -l fr_FR.UTF-8 -o gen/fr.po", ["/repo/gen/fr.po"]],
    ["msginit --no-translator -i gen/messages.pot -l ja_JP.UTF-8", ["/repo/ja.po"]],
    ["msginit -i gen/messages.pot", []],
    ["msgmerge -U --previous po/fr.po gen/messages.pot", ["/repo/po/fr.po"]],
    ["msgmerge -U --backup po/fr.po gen/messages.pot", ["/repo/po/fr.po", "/repo/po/fr.po~"]],
    ["msgmerge -o gen/merged.po po/fr.po gen/messages.pot", ["/repo/gen/merged.po"]],
    ["msgmerge po/fr.po gen/messages.pot", []],
    ["msgmerge --compendium=po/old.po -U po/fr.po gen/messages.pot", ["/repo/po/fr.po"]],
    ["msgfmt -c -o gen/fr.mo po/fr.po", ["/repo/gen/fr.mo"]],
    ["msgfmt po/fr.po", ["/repo/messages.mo"]],
    ["msgfmt --strict -o gen/fr po/fr.po", ["/repo/gen/fr.mo"]],
    ["msgfmt -c --statistics -o /dev/null po/fr.po", []],
    ["msgfmt -o - po/fr.po", []],
    ["msgfmt --desktop --template=src/app.desktop.in -d po -o gen/app.desktop", ["/repo/gen/app.desktop"]],
    ["msgfmt --desktop --template=src/app.desktop.in -d po", []],
    ["msgfmt --java -r Messages -l fr -d gen/classes po/fr.po", ["/repo/gen/classes"]],
    ["msgfmt --tcl -l fr -d gen/tcl po/fr.po", ["/repo/gen/tcl"]],
    ["msgunfmt gen/fr.mo -o gen/fr.po", ["/repo/gen/fr.po"]],
    ["msgunfmt gen/fr.mo", []],
    ["msgcat -o gen/all.po po/fr.po po/de.po", ["/repo/gen/all.po"]],
    ["msgcat po/fr.po po/de.po", []],
    ["msgattrib --only-fuzzy -o gen/fuzzy.po po/fr.po", ["/repo/gen/fuzzy.po"]],
    ["msgattrib --only-file=gen/only.txt po/fr.po", []],
    ["msgcomm --more-than=2 -o gen/common.po po/fr.po po/de.po", ["/repo/gen/common.po"]],
    ["msgcomm po/fr.po po/de.po", []],
    ["msgconv -t utf-8 -o gen/fr.po po/fr-iso.po", ["/repo/gen/fr.po"]],
    ["msgconv -t utf-8 po/fr-iso.po", []],
    ["msgfilter -i po/fr.po -o gen/fr.po sed -e s/hello/bonjour/", ["/repo/gen/fr.po"]],
    ["msgfilter sed -e s/hello/bonjour/", []],
    ["msgen --lang=fr -o gen/fr.po gen/messages.pot", ["/repo/gen/fr.po"]],
    ["msgen gen/messages.pot", []],
    ["msggrep -i -e hello po/fr.po", []],
    ["msggrep -e hello -o gen/hits.po po/fr.po", ["/repo/gen/hits.po"]],
    ["msguniq --repeated -o gen/dup.po po/fr.po", ["/repo/gen/dup.po"]],
    ["msguniq po/fr.po", []],
    ["msgcmp po/fr.po gen/messages.pot", []],
    ["gettext hello", []],
    ["ngettext one many 2", []],
    ["envsubst gen/template.txt", []],
    ["msgexec echo po/fr.po", []],
    ["gettextize --copy", ["/repo/po"]],
    ["gettextize --intl --copy", ["/repo/po", "/repo/intl"]],
    ["csv2po gen/fr.csv gen/fr.po", ["/repo/gen/fr.po"]],
    ["po2csv po/fr.po gen/fr.csv", ["/repo/gen/fr.csv"]],
    ["xliff2po -t po/fr.po gen/fr.xlf gen/fr-back.po", ["/repo/gen/fr-back.po"]],
    ["po2xliff po/fr.po gen/fr.xlf", ["/repo/gen/fr.xlf"]],
    ["oo2po gen/ui.sdf gen/ui.po", ["/repo/gen/ui.po"]],
    ["po2oo -t gen/ui.sdf po/fr.po gen/ui-fr.sdf", ["/repo/gen/ui-fr.sdf"]],
    ["oo2xliff gen/ui.sdf gen/ui.xlf", ["/repo/gen/ui.xlf"]],
    ["xliff2oo gen/ui.xlf gen/ui.sdf", ["/repo/gen/ui.sdf"]],
    ["moz2po gen/mozilla gen/mozilla-po", ["/repo/gen/mozilla-po"]],
    ["po2moz po/fr.po gen/mozilla-fr", ["/repo/gen/mozilla-fr"]],
    ["prop2po gen/messages.properties gen/messages.po", ["/repo/gen/messages.po"]],
    ["po2prop po/fr.po gen/messages_fr.properties", ["/repo/gen/messages_fr.properties"]],
    ["dtd2po gen/app.dtd gen/app.po", ["/repo/gen/app.po"]],
    ["po2dtd po/fr.po gen/app-fr.dtd", ["/repo/gen/app-fr.dtd"]],
    ["ini2po gen/app.ini gen/app.po", ["/repo/gen/app.po"]],
    ["po2ini po/fr.po gen/app-fr.ini", ["/repo/gen/app-fr.ini"]],
    ["php2po gen/lang.php gen/lang.po", ["/repo/gen/lang.po"]],
    ["po2php po/fr.po gen/lang-fr.php", ["/repo/gen/lang-fr.php"]],
    ["rc2po gen/app.rc gen/app.po", ["/repo/gen/app.po"]],
    ["po2rc po/fr.po gen/app-fr.rc", ["/repo/gen/app-fr.rc"]],
    ["ts2po gen/app_fr.ts gen/app_fr.po", ["/repo/gen/app_fr.po"]],
    ["po2ts po/fr.po gen/app_fr.ts", ["/repo/gen/app_fr.ts"]],
    ["tmx2po gen/memory.tmx gen/memory.po", ["/repo/gen/memory.po"]],
    ["po2tmx po/fr.po gen/memory-fr.tmx", ["/repo/gen/memory-fr.tmx"]],
    ["txt2po gen/notes.txt gen/notes.po", ["/repo/gen/notes.po"]],
    ["po2txt po/fr.po gen/notes-fr.txt", ["/repo/gen/notes-fr.txt"]],
    ["html2po gen/page.html gen/page.po", ["/repo/gen/page.po"]],
    ["po2html po/fr.po gen/page-fr.html", ["/repo/gen/page-fr.html"]],
    ["json2po gen/fr.json gen/fr.po", ["/repo/gen/fr.po"]],
    ["po2json po/fr.po gen/fr.json", ["/repo/gen/fr.json"]],
    ["ical2po gen/calendar.ics gen/calendar.po", ["/repo/gen/calendar.po"]],
    ["po2ical po/fr.po gen/calendar-fr.ics", ["/repo/gen/calendar-fr.ics"]],
    ["sub2po gen/movie.srt gen/movie.po", ["/repo/gen/movie.po"]],
    ["po2sub po/fr.po gen/movie-fr.srt", ["/repo/gen/movie-fr.srt"]],
    ["strings2po gen/Localizable.strings gen/fr.po", ["/repo/gen/fr.po"]],
    ["po2strings po/fr.po gen/fr.strings", ["/repo/gen/fr.strings"]],
    ["pot2po gen/messages.pot gen/fr.po", ["/repo/gen/fr.po"]],
    ["pocompile po/fr.po gen/fr.mo", ["/repo/gen/fr.mo"]],
    ["podebug --rewrite=unicode po/fr.po gen/debug.po", ["/repo/gen/debug.po"]],
    ["pofilter --test=accelerators po/fr.po gen/check.po", ["/repo/gen/check.po"]],
    ["pogrep --search=hello po/fr.po gen/hits.po", ["/repo/gen/hits.po"]],
    ["pomerge -t po/fr.po gen/fixed.po gen/merged.po", ["/repo/gen/merged.po"]],
    ["csv2tbx gen/terms.csv gen/terms.tbx", ["/repo/gen/terms.tbx"]],
    ["pocount po/fr.po", []],
    ["po2xliff po/fr.po", []],
    ["po2xliff -i po/fr.po -o gen/fr.xlf", ["/repo/gen/fr.xlf"]],
    ["pybabel extract -F babel.cfg -o gen/messages.pot src", ["/repo/gen/messages.pot"]],
    ["pybabel extract src", []],
    ["pybabel init -i gen/messages.pot -d gen/locale -l fr", ["/repo/gen/locale/fr/LC_MESSAGES/messages.po"]],
    ["pybabel update -i gen/messages.pot -d gen/locale", ["/repo/gen/locale"]],
    ["pybabel update --check -i gen/messages.pot -d gen/locale", []],
    ["pybabel compile -d gen/locale -l fr", ["/repo/gen/locale/fr/LC_MESSAGES/messages.mo"]],
    ["pybabel compile -d gen/locale", ["/repo/gen/locale"]],
    ["pybabel compile -i gen/locale/fr/LC_MESSAGES/messages.po", ["/repo/gen/locale/fr/LC_MESSAGES/messages.mo"]],
    ["pybabel compile -d gen/locale -l fr -D 'django djangojs'", ["/repo/gen/locale/fr/LC_MESSAGES/django.mo", "/repo/gen/locale/fr/LC_MESSAGES/djangojs.mo"]],
    ["pybabel concat -o gen/all.po po/fr.po po/de.po", ["/repo/gen/all.po"]],
    ["pybabel merge -o gen/merged.po po/fr.po gen/messages.pot", ["/repo/gen/merged.po"]],
    ["django-admin makemessages -l fr -l de", ["/repo/locale/fr/LC_MESSAGES/django.po", "/repo/locale/de/LC_MESSAGES/django.po"]],
    ["django-admin makemessages -a", ["/repo/locale"]],
    ["django-admin makemessages -l fr --keep-pot", ["/repo/locale/fr/LC_MESSAGES/django.po", "/repo/locale/django.pot"]],
    ["django-admin makemessages -d djangojs -l fr", ["/repo/locale/fr/LC_MESSAGES/djangojs.po"]],
    ["django-admin compilemessages -l fr", ["/repo/locale/fr/LC_MESSAGES"]],
    ["django-admin compilemessages", ["/repo/locale"]],
    ["python3 manage.py makemessages -l fr", ["/repo/locale/fr/LC_MESSAGES/django.po"]],
    ["python3 -m django compilemessages -l fr", ["/repo/locale/fr/LC_MESSAGES"]],
    ["django-admin check", []],
    ["formatjs extract 'src/**/*.tsx' --out-file gen/messages.json", ["/repo/gen/messages.json"]],
    ["formatjs extract src/app.tsx", []],
    ["formatjs extract --messages-dir gen/messages src/app.tsx", ["/repo/gen/messages"]],
    ["formatjs compile gen/fr.json --ast --out-file gen/compiled/fr.json", ["/repo/gen/compiled/fr.json"]],
    ["formatjs compile gen/fr.json", []],
    ["formatjs compile-folder gen/lang gen/compiled", ["/repo/gen/compiled"]],
    ["formatjs verify gen/fr.json", []],
    ["i18next 'src/**/*.{js,jsx}' -o 'gen/locales/$LOCALE/$NAMESPACE.json'", ["/repo/gen/locales"]],
    ["i18next-parser -o gen/fr.json src/app.js", ["/repo/gen/fr.json"]],
    ["vue-i18n-extract report --vueFiles 'src/**/*.vue' --languageFiles 'gen/locales/*.json' --output gen/report.json", ["/repo/gen/report.json"]],
    ["vue-i18n-extract add --vueFiles 'src/**/*.vue' --languageFiles 'gen/locales/*.json'", ["/repo/gen/locales"]],
    ["i18n-tasks normalize", ["/repo/config/locales"]],
    ["i18n-tasks add-missing", ["/repo/config/locales"]],
    ["i18n-tasks health", []],
    ["paraglide-js compile --project ./project.inlang --outdir gen/paraglide", ["/repo/gen/paraglide"]],
    ["paraglide-js compile", ["/repo/src/paraglide"]],
    ["intltool-merge -d po src/app.desktop.in gen/app.desktop", ["/repo/gen/app.desktop"]],
    ["intltool-merge -x po src/app.xml.in gen/app.xml", ["/repo/gen/app.xml"]],
    ["intltool-merge -c gen/merge-cache -d po src/app.desktop.in gen/app.desktop", ["/repo/gen/merge-cache", "/repo/gen/app.desktop"]],
    ["intltool-extract --type=gettext/ini src/app.desktop.in", ["/repo/src/app.desktop.in.h"]],
    ["intltool-extract --srcdir=gen src/app.desktop.in", ["/repo/gen/app.desktop.in.h"]],
    ["intltool-update fr", ["/repo/fr.po"]],
    ["intltool-update --pot", ["/repo"]],
    ["po4a gen/po4a.cfg", ["/repo"]],
    ["po4a --no-update --no-translations gen/po4a.cfg", []],
    ["po4a-gettextize -f text -m doc/manual.md -p gen/manual.pot", ["/repo/gen/manual.pot"]],
    ["po4a-translate -f text -m doc/manual.md -p po/fr.po -l gen/manual.fr.md", ["/repo/gen/manual.fr.md"]],
    ["po4a-translate -o markdown -f text -m doc/manual.md -p po/fr.po -l gen/manual.fr.md", ["/repo/gen/manual.fr.md"]],
    ["po4a-updatepo -f text -m doc/manual.md -p po/fr.po", ["/repo/po/fr.po"]],
    ["po4a-normalize -f text -m doc/manual.md -p gen/manual.pot -l gen/manual.norm.md", ["/repo/gen/manual.pot", "/repo/gen/manual.norm.md"]],
    ["lupdate -ts gen/app_fr.ts src", ["/repo/gen/app_fr.ts"]],
    ["lupdate app.pro", ["/repo"]],
    ["lupdate src", []],
    ["lrelease -qm gen/app_fr.qm gen/app_fr.ts", ["/repo/gen/app_fr.qm"]],
    ["lrelease gen/app_fr.ts", ["/repo/gen/app_fr.qm"]],
    ["lconvert -i gen/app_fr.ts -o gen/app_fr.po", ["/repo/gen/app_fr.po"]],
    ["lconvert gen/app_fr.ts gen/app_fr.po", ["/repo/gen/app_fr.po"]],
    ["genstrings -o gen/strings src/App.m", ["/repo/gen/strings/Localizable.strings"]],
    ["genstrings src/App.m", ["/repo/Localizable.strings"]],
    ["ibtool --write gen/Main.xib src/Main.xib", ["/repo/gen/Main.xib"]],
    ["ibtool --export-strings-file gen/Main.strings src/Main.xib", ["/repo/gen/Main.strings"]],
    ["ibtool --import-strings-file gen/fr.strings --write gen/fr/Main.xib src/Main.xib", ["/repo/gen/fr/Main.xib"]],
    ["plutil -convert xml1 gen/app.plist", ["/repo/gen/app.plist"]],
    ["plutil -convert json -o gen/app.json gen/app.plist", ["/repo/gen/app.json"]],
    ["plutil -replace CFBundleName -string App gen/Info.plist", ["/repo/gen/Info.plist"]],
    ["plutil -p gen/Info.plist", []],
    ["plutil -lint gen/Info.plist", []],
    ["native2ascii -encoding UTF-8 gen/in.properties gen/out.properties", ["/repo/gen/out.properties"]],
    ["native2ascii gen/in.properties", []],
    ["resgen gen/app.resx gen/app.resources", ["/repo/gen/app.resources"]],
    ["resgen gen/app.resx", ["/repo/app.resources"]],
    ["iconv -f utf-8 -t latin1 -o gen/out.txt gen/in.txt", ["/repo/gen/out.txt"]],
    ["iconv -f utf-8 -t latin1 gen/in.txt", []],
    ["iconv -l", []],
    ["recode utf8..latin1 gen/a.txt gen/b.txt", ["/repo/gen/a.txt", "/repo/gen/b.txt"]],
    ["recode utf8..latin1", []],
    ["enca -x utf8 gen/a.txt", ["/repo/gen/a.txt"]],
    ["enca -L french gen/a.txt", []],
    ["convmv -f latin1 -t utf8 --notest gen/a.txt", ["/repo/gen/a.txt"]],
    ["convmv -f latin1 -t utf8 gen/a.txt", []],
    ["genrb -d gen/res data/fr.txt", ["/repo/gen/res/fr.res"]],
    ["genrb data/fr.txt", ["/repo/data/fr.res"]],
    ["genrb --write-java -d gen/java data/fr.txt", ["/repo/gen/java/fr.java"]],
    ["makeconv -d gen/cnv data/utf8.ucm", ["/repo/gen/cnv/utf8.cnv"]],
    ["derb -d gen/txt fr", ["/repo/gen/txt/fr.txt"]],
    ["derb fr", []],
    ["genbrk -r data/rules.txt -o gen/rules.brk", ["/repo/gen/rules.brk"]],
    ["pkgdata -d gen/pkg -p app data/list.txt", ["/repo/gen/pkg"]],
    ["uv run pybabel compile -d gen/locale -l fr", ["/repo/gen/locale/fr/LC_MESSAGES/messages.mo"]],
    ["pnpm exec formatjs extract src/app.tsx --out-file gen/messages.json", ["/repo/gen/messages.json"]],
    ["npx formatjs compile gen/fr.json --out-file gen/compiled.json", ["/repo/gen/compiled.json"]],
    ["conda run -n i18n msgfmt -o gen/fr.mo po/fr.po", ["/repo/gen/fr.mo"]],
    ["timeout 60 msgfmt -o gen/fr.mo po/fr.po", ["/repo/gen/fr.mo"]],
    ["xvfb-run -a -e gen/xvfb.err lupdate -ts gen/app_fr.ts src", ["/repo/gen/xvfb.err", "/repo/gen/app_fr.ts"]],
    ["pnpm run translate", []],
    ["sudo msgfmt -o gen/fr.mo po/fr.po", ["/repo/gen/fr.mo"]],
    ["env LANG=fr msgfmt -o gen/fr.mo po/fr.po", ["/repo/gen/fr.mo"]],
    ["/usr/bin/msgfmt -o gen/fr.mo po/fr.po", ["/repo/gen/fr.mo"]],
    ["msgfmt --help", []],
    ["pybabel --version", []],
    ["msggrep -e --help -o gen/hits.po po/fr.po", ["/repo/gen/hits.po"]],
    ["msgfilter -i po/fr.po -o gen/fr.po sed --help", ["/repo/gen/fr.po"]],
    ["msggrep --help -o gen/hits.po po/fr.po", []],
    ["msggrep -e hello --help -o gen/hits.po po/fr.po", []],
    ["msgfilter --help -o gen/fr.po sed -e s/hello/bonjour/", []],
    ["msggrep -e --dry-run -o gen/hits.po po/fr.po", ["/repo/gen/hits.po"]],
    ["msggrep -e hello -o gen/hits.po -- --help", ["/repo/gen/hits.po"]],
    ["pogrep --search --help po/fr.po gen/hits.po", ["/repo/gen/hits.po"]],
    ["pybabel extract --version 1.0 -o gen/messages.pot src", ["/repo/gen/messages.pot"]],
    ["pybabel compile --help -d gen/locale -l fr", []],
    ["pybabel --help compile -d gen/locale -l fr", []],
    ["constructor -o gen/x.po", []],
    ["msgfmt --constructor -o gen/fr.mo po/fr.po", ["/repo/gen/fr.mo"]],
    ["msgfmt -o $DEST po/fr.po", []],
    ["msgfmt -o https://example.com/fr.mo po/fr.po", []],
    ["formatjs extract --dry-run --out-file gen/messages.json src/app.tsx", []],
    ["echo hello > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hello | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["sed -i s/hello/bonjour/ gen/fr.po", ["/repo/s/hello/bonjour", "/repo/gen/fr.po"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
