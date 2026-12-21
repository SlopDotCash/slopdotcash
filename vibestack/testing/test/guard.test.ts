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

describe("shellWrites image and photo tools", () => {
  it("counts the file an image or photo tool writes, as shellWrites is specified to count every file a shell command line writes", () => {
    const cases: [string, string[]][] = [
    ["magick gen/in.png gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["magick convert -resize 50% gen/in.png gen/out.png", ["/repo/gen/out.png"]],
    ["convert gen/in.png -quality 80 gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["convert gen/in.png -write gen/thumb.png null:", ["/repo/gen/thumb.png"]],
    ["montage gen/a.png gen/b.png -geometry +4+4 gen/sheet.png", ["/repo/gen/sheet.png"]],
    ["composite gen/over.png gen/base.png gen/out.png", ["/repo/gen/out.png"]],
    ["compare -metric AE gen/a.png gen/b.png gen/diff.png", ["/repo/gen/diff.png"]],
    ["mogrify -resize 50% gen/a.png gen/b.png", ["/repo/gen/a.png", "/repo/gen/b.png"]],
    ["magick mogrify -path gen/small -format jpg gen/a.png", ["/repo/gen/small/a.jpg"]],
    ["import gen/shot.png", ["/repo/gen/shot.png"]],
    ["gm convert gen/in.png gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["gm mogrify -resize 50% gen/a.png", ["/repo/gen/a.png"]],
    ["identify gen/in.png", []],
    ["magick identify gen/in.png", []],
    ["magick display gen/in.png", ["/repo"]],
    ["convert gen/in.png", []],
    ["magick --help", []],
    ["inkscape gen/logo.svg --export-filename=gen/logo.png", ["/repo/gen/logo.png"]],
    ["inkscape gen/logo.svg -o gen/logo.pdf", ["/repo/gen/logo.pdf"]],
    ["inkscape gen/logo.svg --export-type=png", ["/repo/gen/logo.png"]],
    ["inkscape --export-png=gen/logo.png gen/logo.svg", ["/repo/gen/logo.png"]],
    ["inkscape gen/logo.svg", ["/repo/gen/logo.svg"]],
    ["inkscape", ["/repo"]],
    ["inkscape --query-width gen/chart.svg", []],
    ["inkscape -W gen/chart.svg", []],
    ["inkscape --query-all gen/chart.svg", []],
    ["inkscape -S gen/chart.svg", []],
    ["inkscape --query-x gen/chart.svg", []],
    ["inkscape --query-y gen/chart.svg", []],
    ["inkscape --query-height gen/chart.svg", []],
    ["inkscape -X gen/chart.svg", []],
    ["inkscape -Y gen/chart.svg", []],
    ["inkscape -H gen/chart.svg", []],
    ["inkscape -SW gen/chart.svg", []],
    ["inkscape --query-width --query-id=chart gen/chart.svg", []],
    ["inkscape --query-id chart --query-height gen/chart.svg", []],
    ["inkscape -I chart -W gen/chart.svg", []],
    ["inkscape --query-width --export-filename=gen/chart.png gen/chart.svg", ["/repo/gen/chart.png"]],
    ["inkscape --query-all --export-type=png gen/chart.svg", ["/repo/gen/chart.png"]],
    ["inkscape --query-width --actions=file-save gen/chart.svg", ["/repo/gen/chart.svg"]],
    ["inkscape --query-width --vacuum-defs gen/chart.svg", ["/repo/gen/chart.svg"]],
    ["rsvg-convert -o gen/logo.png gen/logo.svg", ["/repo/gen/logo.png"]],
    ["rsvg-convert gen/logo.svg", []],
    ["cairosvg gen/logo.svg -o gen/logo.pdf", ["/repo/gen/logo.pdf"]],
    ["cairosvg gen/logo.svg", []],
    ["resvg -w 512 gen/logo.svg gen/logo.png", ["/repo/gen/logo.png"]],
    ["svgexport gen/logo.svg gen/logo.png 2x", ["/repo/gen/logo.png"]],
    ["avifenc -q 80 gen/in.png gen/out.avif", ["/repo/gen/out.avif"]],
    ["avifdec gen/in.avif gen/out.png", ["/repo/gen/out.png"]],
    ["heif-convert gen/in.heic gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["cjxl gen/in.png gen/out.jxl", ["/repo/gen/out.jxl"]],
    ["djxl gen/in.jxl gen/out.png", ["/repo/gen/out.png"]],
    ["guetzli --quality 84 gen/in.jpg gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["zopflipng gen/in.png gen/out.png", ["/repo/gen/out.png"]],
    ["jpeg-recompress gen/in.jpg gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["cwebp -q 80 gen/in.png -o gen/out.webp", ["/repo/gen/out.webp"]],
    ["cwebp gen/in.png", []],
    ["dwebp gen/in.webp -o gen/out.png", ["/repo/gen/out.png"]],
    ["gif2webp gen/in.gif -o gen/out.webp", ["/repo/gen/out.webp"]],
    ["img2webp gen/a.png gen/b.png -o gen/anim.webp", ["/repo/gen/anim.webp"]],
    ["webpmux -set exif gen/meta.exif gen/in.webp -o gen/out.webp", ["/repo/gen/out.webp"]],
    ["jpegtran -copy none -outfile gen/out.jpg gen/in.jpg", ["/repo/gen/out.jpg"]],
    ["jpegtran gen/in.jpg", []],
    ["cjpeg -outfile gen/out.jpg gen/in.ppm", ["/repo/gen/out.jpg"]],
    ["djpeg -outfile gen/out.ppm gen/in.jpg", ["/repo/gen/out.ppm"]],
    ["qrencode -o gen/qr.png https://example.com", ["/repo/gen/qr.png"]],
    ["qrencode https://example.com", []],
    ["potrace -o gen/out.svg gen/in.pbm", ["/repo/gen/out.svg"]],
    ["sharp -i gen/in.png -o gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["squoosh --output-dir gen/small gen/in.png", ["/repo/gen/small"]],
    ["squoosh gen/in.png", ["/repo"]],
    ["optipng -o2 gen/in.png", ["/repo/gen/in.png"]],
    ["optipng -out gen/out.png gen/in.png", ["/repo/gen/out.png"]],
    ["optipng -dir gen/small gen/in.png", ["/repo/gen/small"]],
    ["optipng -simulate gen/in.png", []],
    ["oxipng -o 4 gen/in.png", ["/repo/gen/in.png"]],
    ["oxipng --out gen/out.png gen/in.png", ["/repo/gen/out.png"]],
    ["oxipng --stdout gen/in.png", []],
    ["oxipng --pretend gen/in.png", []],
    ["jpegoptim -m80 gen/in.jpg", ["/repo/gen/in.jpg"]],
    ["jpegoptim -d gen/small gen/in.jpg", ["/repo/gen/small"]],
    ["jpegoptim --stdout gen/in.jpg", []],
    ["jpegoptim -n gen/in.jpg", []],
    ["pngquant gen/in.png", ["/repo/gen/in-fs8.png"]],
    ["pngquant --ext .png --force gen/in.png", ["/repo/gen/in.png"]],
    ["pngquant -o gen/out.png gen/in.png", ["/repo/gen/out.png"]],
    ["pngcrush gen/in.png gen/out.png", ["/repo/gen/out.png"]],
    ["pngcrush -d gen/small gen/in.png", ["/repo/gen/small"]],
    ["gifsicle -O3 gen/in.gif -o gen/out.gif", ["/repo/gen/out.gif"]],
    ["gifsicle -b gen/in.gif", ["/repo/gen/in.gif"]],
    ["gifsicle gen/in.gif", []],
    ["svgo gen/logo.svg", ["/repo/gen/logo.svg"]],
    ["svgo -i gen/logo.svg -o gen/logo.min.svg", ["/repo/gen/logo.min.svg"]],
    ["svgo -f gen/icons", ["/repo/gen/icons"]],
    ["exiftool -Artist=Ajuk gen/photo.jpg", ["/repo/gen/photo.jpg", "/repo/gen/photo.jpg_original"]],
    ["exiftool -overwrite_original -Artist=Ajuk gen/photo.jpg", ["/repo/gen/photo.jpg"]],
    ["exiftool -o gen/copy.jpg -Artist=Ajuk gen/photo.jpg", ["/repo/gen/copy.jpg"]],
    ["exiftool gen/photo.jpg", []],
    ["exiv2 -M 'set Exif.Image.Artist Ajuk' gen/photo.jpg", ["/repo/gen/photo.jpg"]],
    ["exiv2 gen/photo.jpg", []],
    ["dcraw gen/raw.cr2", ["/repo/gen/raw.ppm"]],
    ["dcraw -T gen/raw.cr2", ["/repo/gen/raw.tiff"]],
    ["dcraw -c gen/raw.cr2", []],
    ["dcraw -i gen/raw.cr2", []],
    ["tesseract gen/scan.png gen/scan", ["/repo/gen/scan.txt"]],
    ["tesseract -l eng gen/scan.png gen/scan", ["/repo/gen/scan.txt"]],
    ["tesseract gen/scan.png stdout", []],
    ["vips copy gen/in.png gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["vips thumbnail gen/in.png gen/thumb.jpg 256", ["/repo/gen/thumb.jpg"]],
    ["vips resize gen/in.png gen/out.jpg 0.5", ["/repo/gen/out.jpg"]],
    ["vipsheader gen/in.png", []],
    ["darktable-cli gen/raw.cr2 gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["rawtherapee-cli -o gen/out.jpg -c gen/raw.cr2", ["/repo/gen/out.jpg"]],
    ["scrot gen/shot.png", ["/repo/gen/shot.png"]],
    ["scrot", ["/repo"]],
    ["grim gen/shot.png", ["/repo/gen/shot.png"]],
    ["grim -", []],
    ["maim gen/shot.png", ["/repo/gen/shot.png"]],
    ["flameshot full -p gen/shot.png", ["/repo/gen/shot.png"]],
    ["flameshot gui", ["/repo"]],
    ["spectacle -b -o gen/shot.png", ["/repo/gen/shot.png"]],
    ["gnome-screenshot -f gen/shot.png", ["/repo/gen/shot.png"]],
    ["screencapture gen/shot.png", ["/repo/gen/shot.png"]],
    ["xwd -out gen/shot.xwd", ["/repo/gen/shot.xwd"]],
    ["gimp gen/photo.xcf", ["/repo/gen/photo.xcf"]],
    ["gimp", ["/repo"]],
    ["krita gen/art.kra", ["/repo/gen/art.kra"]],
    ["mypaint gen/art.ora", ["/repo/gen/art.ora"]],
    ["pinta gen/photo.png", ["/repo/gen/photo.png"]],
    ["darktable gen/raw.cr2", ["/repo/gen/raw.cr2"]],
    ["dia -e gen/diagram.png gen/diagram.dia", ["/repo/gen/diagram.png"]],
    ["dia gen/diagram.dia", ["/repo/gen/diagram.dia"]],
    ["eog gen/photo.jpg", ["/repo"]],
    ["loupe gen/photo.jpg", ["/repo"]],
    ["feh gen/photo.jpg", ["/repo"]],
    ["imv gen/photo.jpg", ["/repo"]],
    ["viu gen/photo.jpg", []],
    ["chafa gen/photo.jpg", []],
    ["jp2a gen/photo.jpg", []],
    ["pngcheck gen/in.png", []],
    ["webpinfo gen/in.webp", []],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["ls gen", []],
    ["pnpm exec svgo gen/logo.svg", ["/repo/gen/logo.svg"]],
    ["npx @squoosh/cli --output-dir gen/small gen/in.png", ["/repo/gen/small"]],
    ["uvx cairosvg gen/logo.svg -o gen/logo.pdf", ["/repo/gen/logo.pdf"]],
    ["timeout 10 magick gen/in.png gen/out.jpg", ["/repo/gen/out.jpg"]],
    ["sudo optipng gen/in.png", ["/repo/gen/in.png"]],
    ["busybox ls gen", []],
    ];
    for (const [command, expected] of cases) {
      expect(shellWrites(command, "/repo"), command).toEqual(expected);
    }
  });
});
