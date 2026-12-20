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

// Option spellings follow the tools' own documentation: ttx dumping a binary
// font to the .ttx beside it and compiling a .ttx back, with -o/-d naming the
// output (https://pypi.org/project/fonttools/4.3.0/), pyftsubset --output-file
// (https://rsheeter.github.io/font101/), fontmake -o naming output formats
// with --output-path/--output-dir naming where they land
// (https://manpages.debian.org/unstable/fontmake/fontmake.1.en.html), HarfBuzz
// utilities streaming unless --output-file names a file
// (https://harfbuzz.github.io/utilities.html, https://man.archlinux.org/man/hb-subset.1.en),
// and woff2_compress/woff2_decompress deriving the .woff2/.ttf beside the input
// (https://www.ditig.com/script-to-convert-ttf-otf-fonts-to-woff2).
describe("shellWrites font tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a font tool writes", () => {
    const cases: [string, string[]][] = [
    ["ttx -o gen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["ttx fonts/App.ttf", ["/repo/fonts/App.ttx"]],
    ["ttx gen/App.ttx", ["/repo/gen/App.ttf"]],
    ["ttx -d gen fonts/App.otf fonts/Beta.ttf", ["/repo/gen/App.ttx", "/repo/gen/Beta.ttx"]],
    ["ttx -o - -t name fonts/App.ttf", []],
    ["ttx -l fonts/App.ttf", []],
    ["ttx -m fonts/App.ttf -o gen/App.ttf gen/partial.ttx", ["/repo/gen/App.ttf"]],
    ["ttx -t cmap -x glyf fonts/App.ttf", ["/repo/fonts/App.ttx"]],
    ["pyftsubset fonts/App.ttf --unicodes=U+0041-005A --output-file=gen/App-subset.ttf", ["/repo/gen/App-subset.ttf"]],
    ["pyftsubset fonts/App.ttf --unicodes=U+0041", ["/repo/fonts/App.subset.ttf"]],
    ["pyftsubset fonts/App.ttf --flavor=woff2 --text=Hello", ["/repo/fonts/App.subset.woff2"]],
    ["pyftsubset --output-file gen/App.woff2 --flavor=woff2 fonts/App.ttf", ["/repo/gen/App.woff2"]],
    ["pyftmerge -o gen/merged.ttf fonts/App.ttf fonts/Beta.ttf", ["/repo/gen/merged.ttf"]],
    ["pyftmerge fonts/App.ttf fonts/Beta.ttf", ["/repo/merged.ttf"]],
    ["pyftinspect fonts/App.ttf", []],
    ["fonttools ttx -o gen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["fonttools subset fonts/App.ttf --unicodes=U+0041", ["/repo/fonts/App.subset.ttf"]],
    ["fonttools merge fonts/App.ttf fonts/Beta.ttf", ["/repo/merged.ttf"]],
    ["fonttools varLib.instancer fonts/App[wght].ttf wght=700 -o gen/App-Bold.ttf", ["/repo/gen/App-Bold.ttf"]],
    ["fonttools varLib.instancer fonts/App.ttf wght=700", ["/repo/fonts/App-instance.ttf"]],
    ["fonttools varLib -o gen/App-VF.ttf src/App.designspace", ["/repo/gen/App-VF.ttf"]],
    ["fonttools varLib src/App.designspace", ["/repo/src/App-VF.ttf"]],
    ["fonttools ttLib.woff2 compress fonts/App.ttf gen/App.woff2", ["/repo/gen/App.woff2"]],
    ["fonttools ttLib.woff2 compress fonts/App.ttf", ["/repo/fonts/App.woff2"]],
    ["fonttools ttLib.woff2 decompress fonts/App.woff2", ["/repo/fonts/App.ttf"]],
    ["fonttools ttLib.scaleUpem -o gen/App-2000.ttf fonts/App.ttf 2000", ["/repo/gen/App-2000.ttf"]],
    ["fonttools ttLib.scaleUpem fonts/App.ttf 2000", []],
    ["fonttools inspect fonts/App.ttf", []],
    ["fontmake -g src/App.glyphs -o variable --output-path gen/App-VF.ttf", ["/repo/gen/App-VF.ttf"]],
    ["fontmake -g src/App.glyphs -o variable --output-path gen/App-VF.ttf --master-dir gen/master_ufo --instance-dir gen/instance_ttf", ["/repo/gen/App-VF.ttf", "/repo/gen/master_ufo", "/repo/gen/instance_ttf"]],
    ["fontmake -g src/App.glyphs -o ttf --output-dir gen/fonts", ["/repo/gen/fonts"]],
    ["fontmake -g src/App.glyphs -o ttf --output-dir gen/fonts --master-dir gen/master_ufo", ["/repo/gen/fonts", "/repo/gen/master_ufo"]],
    ["fontmake src/App.glyphs -o variable", ["/repo/variable_ttf"]],
    ["fontmake -u src/App-Regular.ufo -o otf ttf", ["/repo/otf", "/repo/ttf"]],
    ["fontmake -m src/App.designspace", ["/repo/otf", "/repo/ttf"]],
    ["fontmake -g src/App.glyphs -o ufo --master-dir gen/master_ufo", ["/repo/master_ufo", "/repo/gen/master_ufo"]],
    ["fontmake -g src/App.glyphs -o ttf --instance-dir gen/instance_ttf -i", ["/repo/ttf", "/repo/gen/instance_ttf"]],
    ["fontc src/App.glyphs --output-dir gen/build", ["/repo/gen/build"]],
    ["fontc src/App.designspace", ["/repo/build"]],
    ["fontc src/App.glyphs --output-file gen/App.ttf", ["/repo/gen/App.ttf"]],
    ["hb-subset fonts/App.ttf --unicodes=U+0041 -o gen/App-subset.ttf", ["/repo/gen/App-subset.ttf"]],
    ["hb-subset fonts/App.ttf ABC", []],
    ["hb-subset --output-file=gen/App-subset.ttf fonts/App.ttf ABC", ["/repo/gen/App-subset.ttf"]],
    ["hb-view fonts/App.ttf Hello --output-file=gen/preview.png", ["/repo/gen/preview.png"]],
    ["hb-view fonts/App.ttf Hello", []],
    ["hb-raster -O png -o gen/preview.png fonts/App.ttf Hello", ["/repo/gen/preview.png"]],
    ["hb-vector -o gen/preview.svg fonts/App.ttf Hello", ["/repo/gen/preview.svg"]],
    ["hb-shape fonts/App.ttf Hello", []],
    ["hb-shape -o gen/shaping.txt fonts/App.ttf Hello", ["/repo/gen/shaping.txt"]],
    ["hb-info fonts/App.ttf", []],
    ["hb-info --output-file=gen/info.txt fonts/App.ttf", ["/repo/gen/info.txt"]],
    ["fc-cache fonts", []],
    ["fc-cache -f -v gen/fonts", []],
    ["fc-cache", []],
    ["fc-list : family", []],
    ["fc-match App", []],
    ["fc-query fonts/App.ttf", []],
    ["fc-scan fonts/App.ttf", []],
    ["fc-validate fonts/App.ttf", []],
    ["fc-cat fonts", []],
    ["mkfontscale fonts", ["/repo/fonts/fonts.scale"]],
    ["mkfontscale", ["/repo/fonts.scale"]],
    ["mkfontscale -o gen/fonts.scale fonts", ["/repo/gen/fonts.scale"]],
    ["mkfontdir fonts", ["/repo/fonts/fonts.dir"]],
    ["mkfontdir -e iso8859-1 gen/fonts", ["/repo/gen/fonts/fonts.dir"]],
    ["bdftopcf -o gen/App.pcf fonts/App.bdf", ["/repo/gen/App.pcf"]],
    ["bdftopcf fonts/App.bdf", []],
    ["pcftobdf -o gen/App.bdf fonts/App.pcf", ["/repo/gen/App.bdf"]],
    ["pcftobdf fonts/App.pcf", []],
    ["fonttosfnt -m encodings/iso8859-1.enc -o gen/App.ttf fonts/App.bdf", ["/repo/gen/App.ttf"]],
    ["fonttosfnt fonts/App.bdf", []],
    ["otfinfo -i fonts/App.otf", []],
    ["ttfinfo fonts/App.ttf", []],
    ["printafm fonts/App.afm", []],
    ["otf2otc -o gen/App.ttc fonts/App-Regular.otf fonts/App-Bold.otf", ["/repo/gen/App.ttc"]],
    ["otf2otc fonts/App-Regular.otf fonts/App-Bold.otf", ["/repo/fonts/App-Regular.ttc", "/repo/fonts/App-Bold.ttc"]],
    ["otc2otf fonts/App.ttc", ["/repo/fonts/App.otf"]],
    ["tx -cff fonts/App.otf gen/App.cff", ["/repo/gen/App.cff"]],
    ["tx -dump fonts/App.otf", []],
    ["makeotf -f src/App-Regular.ufo -o gen/App-Regular.otf", ["/repo/gen/App-Regular.otf"]],
    ["makeotf -f src/App-Regular.ufo -ff src/features.fea", ["/repo/App-Regular.otf"]],
    ["checkoutlinesufo src/App-Regular.ufo", ["/repo/src/App-Regular.ufo"]],
    ["checkoutlinesufo -o gen/App-Regular.ufo src/App-Regular.ufo", ["/repo/gen/App-Regular.ufo"]],
    ["autohint src/App-Regular.ufo", ["/repo/src/App-Regular.ufo"]],
    ["psautohint -o gen/App-Regular.ufo src/App-Regular.ufo", ["/repo/gen/App-Regular.ufo"]],
    ["otfautohint fonts/App.otf", ["/repo/fonts/App.otf"]],
    ["otfautohint -o gen/App.otf fonts/App.otf", ["/repo/gen/App.otf"]],
    ["ttfautohint fonts/App.ttf gen/App-hinted.ttf", ["/repo/gen/App-hinted.ttf"]],
    ["ttfautohint -l 8 -r 50 fonts/App.ttf gen/App-hinted.ttf", ["/repo/gen/App-hinted.ttf"]],
    ["t1disasm fonts/App.pfb gen/App.t1", ["/repo/gen/App.t1"]],
    ["t1disasm fonts/App.pfb", []],
    ["t1asm gen/App.t1 gen/App.pfb", ["/repo/gen/App.pfb"]],
    ["t1binary fonts/App.pfa gen/App.pfb", ["/repo/gen/App.pfb"]],
    ["t1ascii fonts/App.pfb gen/App.pfa", ["/repo/gen/App.pfa"]],
    ["t1unmac fonts/App.mac gen/App.pfb", ["/repo/gen/App.pfb"]],
    ["t1mac fonts/App.pfb gen/App.mac", ["/repo/gen/App.mac"]],
    ["fondu fonts/App.dfont", ["/repo/fonts/App.ttf"]],
    ["woff2_compress fonts/App.ttf", ["/repo/fonts/App.woff2"]],
    ["woff2_decompress fonts/App.woff2", ["/repo/fonts/App.ttf"]],
    ["woff2_info fonts/App.woff2", []],
    ["sfnt2woff fonts/App.ttf", ["/repo/fonts/App.woff"]],
    ["sfnt2woff -o gen/App.woff fonts/App.ttf", ["/repo/gen/App.woff"]],
    ["woff2sfnt -o gen/App.ttf fonts/App.woff", ["/repo/gen/App.ttf"]],
    ["woff2sfnt fonts/App.woff", []],
    ["ttf2woff fonts/App.ttf gen/App.woff", ["/repo/gen/App.woff"]],
    ["ttf2eot fonts/App.ttf", []],
    ["eot2ttf fonts/App.eot gen/App.ttf", ["/repo/gen/App.ttf"]],
    ["svg2ttf icons/app.svg gen/app.ttf", ["/repo/gen/app.ttf"]],
    ["ttf2svg fonts/App.ttf gen/App.svg", ["/repo/gen/App.svg"]],
    ["glyphhanger --subset=fonts/App.ttf --formats=woff2,woff", ["/repo/fonts/App-subset.woff2", "/repo/fonts/App-subset.woff"]],
    ["glyphhanger --subset=fonts/App.ttf --output=gen/fonts", ["/repo/gen/fonts/App-subset.woff2", "/repo/gen/fonts/App-subset.woff", "/repo/gen/fonts/App-subset.ttf"]],
    ["glyphhanger https://example.com", []],
    ["subfont gen/index.html", ["/repo/gen/index.html"]],
    ["subfont -o gen/dist gen/index.html", ["/repo/gen/dist"]],
    ["fantasticon icons --output-dir gen/icons --name app-icons", ["/repo/gen/icons"]],
    ["fantasticon icons", ["/repo/icons-dist"]],
    ["svgtofont --sources icons --output gen/fonts", ["/repo/gen/fonts"]],
    ["svgtofont --sources icons", ["/repo/fonts"]],
    ["webfont icons/*.svg --dest gen/fonts --font-name app-icons", ["/repo/gen/fonts"]],
    ["webfont icons/*.svg", ["/repo/fonts"]],
    ["font-patcher fonts/App.ttf --outputdir gen/patched", ["/repo/gen/patched"]],
    ["font-patcher --complete fonts/App.ttf", ["/repo/fonts/App.ttf"]],
    ["nanoemoji src/emoji.toml", ["/repo/build"]],
    ["nanoemoji --output_file gen/Emoji.ttf src/emoji.toml", ["/repo/gen/Emoji.ttf"]],
    ["nanoemoji --build_dir gen/build src/emoji.toml", ["/repo/gen/build"]],
    ["picosvg icons/emoji.svg gen/emoji.svg", ["/repo/gen/emoji.svg"]],
    ["ots-sanitize fonts/App.ttf gen/App.ttf", ["/repo/gen/App.ttf"]],
    ["ots-sanitize fonts/App.ttf", []],
    ["fontimage --o gen/preview.png fonts/App.ttf", ["/repo/gen/preview.png"]],
    ["fontimage fonts/App.ttf", []],
    ["fontlint src/App.sfd", []],
    ["sfddiff src/App.sfd src/Beta.sfd", []],
    ["fontforge -c Generate src/App.sfd", []],
    ["fontforge -c 'Open($1); Generate(\"gen/App.ttf\")' src/App.sfd", ["/repo/gen/App.ttf"]],
    ["fontforge -c 'Open($1); Generate($2)' src/App.sfd gen/App.ttf", ["/repo/gen/App.ttf"]],
    ["fontforge -lang=py -c 'font.generate(\"gen/App.ttf\")' src/App.sfd", ["/repo/gen/App.ttf"]],
    ["fontforge -c 'Save(\"gen/App.sfd\")' src/App.sfd", ["/repo/gen/App.sfd"]],
    ["fontforge -script convert.pe src/App.sfd gen/App.ttf", []],
    ["fontforge src/App.sfd", []],
    ["fontbakery check-googlefonts fonts/App.ttf --html gen/report.html --json gen/report.json", ["/repo/gen/report.html", "/repo/gen/report.json"]],
    ["fontbakery check-universal fonts/App.ttf", []],
    ["fontbakery check-googlefonts -o gen/fontbakery.log fonts/App.ttf", ["/repo/gen/fontbakery.log"]],
    ["gftools builder src/config.yaml", ["/repo/fonts"]],
    ["gftools builder --output-dir gen/fonts src/config.yaml", ["/repo/gen/fonts"]],
    ["gftools fix-hinting fonts/App.ttf", ["/repo/fonts/App.ttf"]],
    ["gftools fix-dsig -o gen/App.ttf fonts/App.ttf", ["/repo/gen/App.ttf"]],
    ["gftools gen-stat fonts/App.ttf", ["/repo/fonts/App.ttf"]],
    ["gftools list-panose fonts/App.ttf", []],
    ["ufonormalizer src/App-Regular.ufo", ["/repo/src/App-Regular.ufo"]],
    ["ufonormalizer --check src/App-Regular.ufo", []],
    ["ufonormalizer -o gen/App-Regular.ufo src/App-Regular.ufo", ["/repo/gen/App-Regular.ufo"]],
    ["designspaceProblems src/App.designspace", []],
    ["diffenator2 fonts/App-Regular.ttf fonts/App-Bold.ttf -o gen/diff", ["/repo/gen/diff"]],
    ["diffenator fonts/App-Regular.ttf fonts/App-Bold.ttf", ["/repo/diffenator"]],
    ["tftopl fonts/cmr10.tfm", ["/repo/fonts/cmr10.pl"]],
    ["tftopl fonts/cmr10.tfm gen/cmr10.pl", ["/repo/gen/cmr10.pl"]],
    ["pltotf gen/cmr10.pl", ["/repo/gen/cmr10.tfm"]],
    ["vftovp fonts/cmr10.vf", ["/repo/fonts/cmr10.vpl"]],
    ["vptovf gen/cmr10.vpl", ["/repo/gen/cmr10.vf", "/repo/gen/cmr10.tfm"]],
    ["vptovf gen/cmr10.vpl gen/cmr10.vf gen/cmr10.tfm", ["/repo/gen/cmr10.vf", "/repo/gen/cmr10.tfm"]],
    ["pktogf fonts/cmr10.pk", ["/repo/fonts/cmr10.gf"]],
    ["gftopk fonts/cmr10.gf", ["/repo/fonts/cmr10.pk"]],
    ["gftype fonts/cmr10.gf", []],
    ["mf cmr10", ["/repo/cmr10.tfm", "/repo/cmr10.log"]],
    ["mf -output-directory gen cmr10", ["/repo/gen/cmr10.tfm", "/repo/gen/cmr10.log"]],
    ["mf -jobname gen/cmr10 cmr10", ["/repo/gen/cmr10.tfm", "/repo/gen/cmr10.log"]],
    ["afm2tfm fonts/App.afm", ["/repo/fonts/App.tfm"]],
    ["afm2tfm -v gen/App.vpl fonts/App.afm", ["/repo/fonts/App.tfm", "/repo/gen/App.vpl"]],
    ["otftotfm -a fonts/App.otf", ["/repo/fonts/App.tfm"]],
    ["otftotfm --tfm-directory gen/tfm fonts/App.otf", ["/repo/gen/tfm/App.tfm"]],
    ["ttf2tfm fonts/App.ttf gen/App.tfm", ["/repo/gen/App.tfm"]],
    ["ttf2tfm fonts/App.ttf", ["/repo/fonts/App.tfm"]],
    ["ttf2pk fonts/App.ttf gen/App.pk", ["/repo/gen/App.pk"]],
    ["ttf2pk fonts/App.ttf", ["/repo/fonts/App.pk"]],
    ["ttf2afm -o gen/App.afm fonts/App.ttf", ["/repo/gen/App.afm"]],
    ["ttf2afm fonts/App.ttf", []],
    ["afm2pl fonts/App.afm gen/App.pl", ["/repo/gen/App.pl"]],
    ["bdf2psf fonts/App.bdf gen/App.psf", ["/repo/gen/App.psf"]],
    ["psf2txt fonts/App.psf gen/App.txt", ["/repo/gen/App.txt"]],
    ["txt2psf gen/App.txt gen/App.psf", ["/repo/gen/App.psf"]],
    ["showconsolefont -O gen/console.psf", ["/repo/gen/console.psf"]],
    ["showconsolefont", []],
    ["setfont fonts/App.psf", []],
    ["hex2bdf fonts/unifont.hex gen/unifont.bdf", ["/repo/gen/unifont.bdf"]],
    ["bdf2hex fonts/unifont.bdf gen/unifont.hex", ["/repo/gen/unifont.hex"]],
    ["ttx --help", []],
    ["fontmake --version", []],
    ["pyftsubset fonts/App.ttf --dry-run --output-file=gen/App.ttf", []],
    ["uv run fontmake -g src/App.glyphs -o variable", ["/repo/variable_ttf"]],
    ["pnpm exec glyphhanger --subset=fonts/App.ttf --formats=woff2", ["/repo/fonts/App-subset.woff2"]],
    ["npx fantasticon icons --output-dir gen/icons", ["/repo/gen/icons"]],
    ["conda run -n fonts ttx -o gen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["timeout 60 ttx -o gen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["xvfb-run -a -e gen/xvfb.err fontforge -c Generate", ["/repo/gen/xvfb.err"]],
    ["sudo fc-cache fonts", []],
    ["env LC_ALL=C ttx fonts/App.ttf", ["/repo/fonts/App.ttx"]],
    ["/usr/bin/ttx -o gen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["python3 -m fontTools.ttx -o gen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["python3 -m fontTools.subset fonts/App.ttf --unicodes=U+0041", ["/repo/fonts/App.subset.ttf"]],
    ["python3 -m fontTools.varLib.instancer fonts/App.ttf wght=700", ["/repo/fonts/App-instance.ttf"]],
    ["pnpm run fonts", []],
    ["constructor fonts/App.ttf", []],
    ["ttx --constructor -o gen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["ttx -o $DEST fonts/App.ttf", []],
    ["ttx -o https://example.com/App.ttx fonts/App.ttf", []],
    ["hb-subset -output-file=gen/App-subset.ttf fonts/App.ttf ABC", ["/repo/gen/App-subset.ttf"]],
    ["ttx -ogen/App.ttx fonts/App.ttf", ["/repo/gen/App.ttx"]],
    ["ttx -- -o.ttf", ["/repo/-o.ttx"]],
    ["ttx fonts/App.ttf > gen/ttx.log", ["/repo/gen/ttx.log", "/repo/fonts/App.ttx"]],
    ["echo hi | tee gen/note.txt", ["/repo/gen/note.txt"]],
    ["sed -i s/a/b/ gen/App.ttx", ["/repo/s/a/b", "/repo/gen/App.ttx"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
