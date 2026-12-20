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

describe("shellWrites media converters", () => {
  it("counts the output a media converter names or derives", () => {
    expect(shellWrites("ffmpeg -i in.mp4 gen/out.mp4", "/repo")).toEqual(["/repo/gen/out.mp4"]);
    expect(shellWrites("ffmpeg -y -i in.mp4 -c:v libx264 -crf 20 -preset slow gen/out.mp4", "/repo")).toEqual(["/repo/gen/out.mp4"]);
    expect(shellWrites("ffmpeg -ss 10 -i in.mp4 -t 5 -vf scale=640:360 gen/clip.webm", "/repo")).toEqual(["/repo/gen/clip.webm"]);
    expect(shellWrites("ffmpeg -i in.mp4 -vn -c:a libmp3lame -b:a 192k gen/out.mp3", "/repo")).toEqual(["/repo/gen/out.mp3"]);
    expect(shellWrites("ffmpeg -i a.mp4 -i b.mp4 -filter_complex '[0][1]concat=n=2' gen/joined.mp4", "/repo")).toEqual(["/repo/gen/joined.mp4"]);
    expect(shellWrites("ffmpeg -i in.mp4 gen/a.mp4 gen/b.webm", "/repo")).toEqual(["/repo/gen/a.mp4", "/repo/gen/b.webm"]);
    expect(shellWrites("ffmpeg -i in.mp4 -map 0:v -c copy gen/video.mp4", "/repo")).toEqual(["/repo/gen/video.mp4"]);
    expect(shellWrites("ffmpeg -pass 1 -passlogfile gen/pass -i in.mp4 -f mp4 gen/out.mp4", "/repo")).toEqual(["/repo/gen/pass", "/repo/gen/out.mp4"]);
    expect(shellWrites("ffmpeg -i in.mp4 -segment_list gen/list.m3u8 -f segment gen/seg%03d.ts", "/repo")).toEqual(["/repo/gen/list.m3u8", "/repo/gen/seg%03d.ts"]);
    expect(shellWrites("avconv -i in.avi gen/out.mp4", "/repo")).toEqual(["/repo/gen/out.mp4"]);
    expect(shellWrites("convert in.png -resize 50% gen/small.png", "/repo")).toEqual(["/repo/gen/small.png"]);
    expect(shellWrites("convert -density 150 in.pdf gen/page.png", "/repo")).toEqual(["/repo/gen/page.png"]);
    expect(shellWrites("convert in.png -write gen/thumb.png -resize 10% gen/small.png", "/repo")).toEqual(["/repo/gen/thumb.png", "/repo/gen/small.png"]);
    expect(shellWrites("convert in.png png:gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("magick in.jpg -quality 80 gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("magick convert in.png gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("mogrify -resize 50% gen/a.png gen/b.png", "/repo")).toEqual(["/repo/gen/a.png", "/repo/gen/b.png"]);
    expect(shellWrites("mogrify -path gen -format jpg in.png", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("mogrify -format webp gen/in.png", "/repo")).toEqual(["/repo/gen/in.webp"]);
    expect(shellWrites("composite -gravity center logo.png base.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("montage a.png b.png -geometry +4+4 gen/sheet.png", "/repo")).toEqual(["/repo/gen/sheet.png"]);
    expect(shellWrites("compare a.png b.png gen/diff.png", "/repo")).toEqual(["/repo/gen/diff.png"]);
    expect(shellWrites("import -window root gen/shot.png", "/repo")).toEqual(["/repo/gen/shot.png"]);
    expect(shellWrites("gm convert in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("sox in.wav gen/out.mp3", "/repo")).toEqual(["/repo/gen/out.mp3"]);
    expect(shellWrites("sox in.wav gen/out.wav trim 0 5", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("sox -r 44100 in.wav -c 2 gen/out.flac gain -3", "/repo")).toEqual(["/repo/gen/out.flac"]);
    expect(shellWrites("sox a.wav b.wav gen/mix.wav", "/repo")).toEqual(["/repo/gen/mix.wav"]);
    expect(shellWrites("sox in.wav gen/out.wav spectrogram -o gen/spec.png", "/repo")).toEqual(["/repo/gen/out.wav", "/repo/gen/spec.png"]);
    expect(shellWrites("sox -n gen/tone.wav synth 3 sine 440", "/repo")).toEqual(["/repo/gen/tone.wav"]);
    expect(shellWrites("rec gen/voice.wav trim 0 10", "/repo")).toEqual(["/repo/gen/voice.wav"]);
    expect(shellWrites("lame -b 192 in.wav gen/out.mp3", "/repo")).toEqual(["/repo/gen/out.mp3"]);
    expect(shellWrites("lame --preset standard media/in.wav", "/repo")).toEqual(["/repo/media/in.mp3"]);
    expect(shellWrites("flac -o gen/out.flac in.wav", "/repo")).toEqual(["/repo/gen/out.flac"]);
    expect(shellWrites("flac media/in.wav", "/repo")).toEqual(["/repo/media/in.flac"]);
    expect(shellWrites("flac -d media/in.flac", "/repo")).toEqual(["/repo/media/in.wav"]);
    expect(shellWrites("flac --output-prefix=gen/ in.wav", "/repo")).toEqual(["/repo/gen/in.flac"]);
    expect(shellWrites("oggenc -q 6 -o gen/out.ogg in.wav", "/repo")).toEqual(["/repo/gen/out.ogg"]);
    expect(shellWrites("oggenc media/in.wav", "/repo")).toEqual(["/repo/media/in.ogg"]);
    expect(shellWrites("oggdec -o gen/out.wav in.ogg", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("oggdec media/in.ogg", "/repo")).toEqual(["/repo/media/in.wav"]);
    expect(shellWrites("opusenc --bitrate 128 in.wav gen/out.opus", "/repo")).toEqual(["/repo/gen/out.opus"]);
    expect(shellWrites("opusdec in.opus gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("speexenc in.wav gen/out.spx", "/repo")).toEqual(["/repo/gen/out.spx"]);
    expect(shellWrites("mpg123 -w gen/out.wav in.mp3", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("faad -o gen/out.wav in.aac", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("fdkaac -b 128 -o gen/out.m4a in.wav", "/repo")).toEqual(["/repo/gen/out.m4a"]);
    expect(shellWrites("wavpack in.wav gen/out.wv", "/repo")).toEqual(["/repo/gen/out.wv"]);
    expect(shellWrites("wvunpack -o gen/out.wav in.wv", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("twolame -b 192 in.wav gen/out.mp2", "/repo")).toEqual(["/repo/gen/out.mp2"]);
    expect(shellWrites("metaflac --set-tag=TITLE=Song gen/in.flac", "/repo")).toEqual(["/repo/gen/in.flac"]);
    expect(shellWrites("metaflac --export-picture-to=gen/cover.jpg in.flac", "/repo")).toEqual(["/repo/gen/cover.jpg"]);
    expect(shellWrites("cwebp -q 80 in.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("cwebp -resize 640 480 in.png -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("dwebp in.webp -o gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("gif2webp in.gif -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("webpmux -set icc profile.icc in.webp -o gen/out.webp", "/repo")).toEqual(["/repo/gen/out.webp"]);
    expect(shellWrites("avifenc -q 60 in.png gen/out.avif", "/repo")).toEqual(["/repo/gen/out.avif"]);
    expect(shellWrites("avifdec in.avif gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("cjxl -q 90 in.png gen/out.jxl", "/repo")).toEqual(["/repo/gen/out.jxl"]);
    expect(shellWrites("djxl in.jxl gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("heif-enc -o gen/out.heic in.jpg", "/repo")).toEqual(["/repo/gen/out.heic"]);
    expect(shellWrites("heif-convert in.heic gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("jpegtran -copy none -outfile gen/out.jpg in.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("cjpeg -quality 85 -outfile gen/out.jpg in.ppm", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("djpeg -outfile gen/out.ppm in.jpg", "/repo")).toEqual(["/repo/gen/out.ppm"]);
    expect(shellWrites("optipng -o2 gen/in.png", "/repo")).toEqual(["/repo/gen/in.png"]);
    expect(shellWrites("optipng -out gen/out.png in.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("optipng -dir gen in.png", "/repo")).toEqual(["/repo/gen/in.png"]);
    expect(shellWrites("pngquant --quality=65-80 media/in.png", "/repo")).toEqual(["/repo/media/in-fs8.png"]);
    expect(shellWrites("pngquant --output gen/out.png in.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("pngquant --ext -opt.png media/in.png", "/repo")).toEqual(["/repo/media/in-opt.png"]);
    expect(shellWrites("jpegoptim -m85 gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("jpegoptim -d gen in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("pngcrush in.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("pngcrush media/in.png", "/repo")).toEqual(["/repo/pngout.png"]);
    expect(shellWrites("pngcrush -d gen in.png", "/repo")).toEqual(["/repo/gen/in.png"]);
    expect(shellWrites("zopflipng in.png gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("gifsicle -O2 in.gif -o gen/out.gif", "/repo")).toEqual(["/repo/gen/out.gif"]);
    expect(shellWrites("gifsicle --batch gen/in.gif", "/repo")).toEqual(["/repo/gen/in.gif"]);
    expect(shellWrites("gifski -o gen/out.gif frame1.png frame2.png", "/repo")).toEqual(["/repo/gen/out.gif"]);
    expect(shellWrites("exiftool -overwrite_original -Artist=Me gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("exiftool -o gen/ in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("exiv2 -M 'set Exif.Image.Artist Me' gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("dcraw media/in.cr2", "/repo")).toEqual(["/repo/media/in.ppm"]);
    expect(shellWrites("dcraw -T media/in.cr2", "/repo")).toEqual(["/repo/media/in.tiff"]);
    expect(shellWrites("vips copy in.png gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("vips thumbnail in.png gen/thumb.jpg 200", "/repo")).toEqual(["/repo/gen/thumb.jpg"]);
    expect(shellWrites("vips dzsave in.png gen/tiles", "/repo")).toEqual(["/repo/gen/tiles"]);
    expect(shellWrites("darktable-cli in.cr2 gen/out.jpg", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("rawtherapee-cli -o gen/out.jpg -c in.cr2", "/repo")).toEqual(["/repo/gen/out.jpg"]);
    expect(shellWrites("potrace -s in.bmp -o gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("autotrace -output-file gen/out.svg in.bmp", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("rsvg-convert -w 200 in.svg -o gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("cairosvg in.svg -o gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("resvg in.svg gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("inkscape in.svg --export-filename=gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("inkscape in.svg --export-type=pdf", "/repo")).toEqual(["/repo/in.pdf"]);
    expect(shellWrites("svgo gen/icon.svg", "/repo")).toEqual(["/repo/gen/icon.svg"]);
    expect(shellWrites("svgo -i in.svg -o gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("scour -i in.svg -o gen/out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("HandBrakeCLI -i in.mkv -o gen/out.mp4 --preset Fast", "/repo")).toEqual(["/repo/gen/out.mp4"]);
    expect(shellWrites("mkvmerge -o gen/out.mkv in.mp4 subs.srt", "/repo")).toEqual(["/repo/gen/out.mkv"]);
    expect(shellWrites("mkvpropedit gen/in.mkv --edit info --set title=Movie", "/repo")).toEqual(["/repo/gen/in.mkv"]);
    expect(shellWrites("mkvextract in.mkv tracks 1:gen/subs.srt", "/repo")).toEqual(["/repo/gen/subs.srt"]);
    expect(shellWrites("MP4Box -add in.mp4 -new gen/out.mp4", "/repo")).toEqual(["/repo/gen/out.mp4"]);
    expect(shellWrites("ffmpegthumbnailer -i in.mp4 -o gen/thumb.jpg -s 320", "/repo")).toEqual(["/repo/gen/thumb.jpg"]);
    expect(shellWrites("sips -s format png in.jpg --out gen/out.png", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("sips -z 100 100 gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x | tee gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("pnpm exec svgo gen/icon.svg", "/repo")).toEqual(["/repo/gen/icon.svg"]);
  });
  it("does not count probing, identifying, version or stdout forms", () => {
    expect(shellWrites("ffmpeg -i in.mp4 -f null -", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -version", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -formats", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -h encoder=libx264", "/repo")).toEqual([]);
    expect(shellWrites("ffprobe -show_format in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("convert in.png null:", "/repo")).toEqual([]);
    expect(shellWrites("convert in.png info:", "/repo")).toEqual([]);
    expect(shellWrites("magick identify in.png", "/repo")).toEqual([]);
    expect(shellWrites("identify in.png", "/repo")).toEqual([]);
    expect(shellWrites("gm identify in.png", "/repo")).toEqual([]);
    expect(shellWrites("sox in.wav -n stat", "/repo")).toEqual([]);
    expect(shellWrites("soxi in.wav", "/repo")).toEqual([]);
    expect(shellWrites("play in.wav", "/repo")).toEqual([]);
    expect(shellWrites("lame in.wav -", "/repo")).toEqual([]);
    expect(shellWrites("flac -t in.flac", "/repo")).toEqual([]);
    expect(shellWrites("flac -c in.wav", "/repo")).toEqual([]);
    expect(shellWrites("mpg123 in.mp3", "/repo")).toEqual([]);
    expect(shellWrites("metaflac --show-tag=TITLE in.flac", "/repo")).toEqual([]);
    expect(shellWrites("webpmux -info in.webp", "/repo")).toEqual([]);
    expect(shellWrites("jpegtran -copy none in.jpg", "/repo")).toEqual([]);
    expect(shellWrites("optipng -simulate in.png", "/repo")).toEqual([]);
    expect(shellWrites("jpegoptim -n in.jpg", "/repo")).toEqual([]);
    expect(shellWrites("gifsicle --info in.gif", "/repo")).toEqual([]);
    expect(shellWrites("gifsicle in.gif", "/repo")).toEqual([]);
    expect(shellWrites("exiftool in.jpg", "/repo")).toEqual([]);
    expect(shellWrites("exiftool -s -s -s -ImageWidth in.jpg", "/repo")).toEqual([]);
    expect(shellWrites("exiv2 in.jpg", "/repo")).toEqual([]);
    expect(shellWrites("dcraw -i in.cr2", "/repo")).toEqual([]);
    expect(shellWrites("dcraw -c in.cr2", "/repo")).toEqual([]);
    expect(shellWrites("rsvg-convert in.svg", "/repo")).toEqual([]);
    expect(shellWrites("inkscape --query-width in.svg", "/repo")).toEqual([]);
    expect(shellWrites("svgo --show-plugins", "/repo")).toEqual([]);
    expect(shellWrites("HandBrakeCLI -i in.mkv --scan", "/repo")).toEqual([]);
    expect(shellWrites("mkvmerge --identify in.mkv", "/repo")).toEqual([]);
    expect(shellWrites("sips -g pixelWidth in.jpg", "/repo")).toEqual([]);
    expect(shellWrites("mediainfo in.mp4", "/repo")).toEqual([]);
  });
  it("does not count an exiftool source selector or read-side option as a write", () => {
    expect(shellWrites("exiftool -srcfile '%d%f.xmp' -XMP:Rating .studio/photo.jpg", "/repo")).toEqual([]);
    expect(shellWrites("exiftool -srcfile @ -XMP:Rating .studio/photo.jpg", "/repo")).toEqual([]);
    expect(decide({ tool: "Bash", command: "exiftool -srcfile '%d%f.xmp' -XMP:Rating .studio/photo.jpg", cwd: process.cwd() })).toEqual({ kind: "allow" });
    expect(decide({ tool: "Bash", command: "exiftool -srcfile @ -XMP:Rating .studio/photo.jpg", cwd: process.cwd() })).toEqual({ kind: "allow" });
    expect(shellWrites("exiftool -overwrite_original .studio/photo.jpg", "/repo")).toEqual([]);
    expect(shellWrites("exiftool -if '$Rating > 3' -x Comment -charset=UTF-8 .studio/photo.jpg", "/repo")).toEqual([]);
    expect(shellWrites("exiv2 -p a .studio/photo.jpg", "/repo")).toEqual([]);
  });
  it("still counts exiftool writes beside a source selector (positive controls)", () => {
    expect(shellWrites("exiftool -srcfile '%d%f.xmp' -XMP:Rating=5 gen/photo.jpg", "/repo")).toEqual(["/repo/gen/photo.jpg"]);
    expect(shellWrites("exiftool -tagsFromFile @ -srcfile '%d%f.jpg' gen/photo.nef", "/repo")).toEqual(["/repo/gen/photo.nef"]);
    expect(shellWrites("exiftool -overwrite_original -Artist=Me gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("exiftool '-XMP-dc:Title=Me' gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("exiftool '-Comment^=' gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("exiftool -w txt media/in.jpg", "/repo")).toEqual(["/repo/media/in.txt"]);
    expect(shellWrites("exiftool -json=gen/tags.json in.jpg", "/repo")).toEqual(["/repo/gen/tags.json"]);
    expect(shellWrites("exiftool -csv=gen/tags.csv in.jpg", "/repo")).toEqual(["/repo/gen/tags.csv"]);
    expect(shellWrites("exiftool -delete_original gen/in.jpg", "/repo")).toEqual(["/repo/gen/in.jpg"]);
    expect(shellWrites("metaflac --import-tags-from=tags.txt gen/in.flac", "/repo")).toEqual(["/repo/gen/in.flac"]);
    expect(shellWrites("mkvpropedit --tags all:tags.xml gen/in.mkv", "/repo")).toEqual(["/repo/gen/in.mkv"]);
  });
  it("consumes ffmpeg colour option values, and documents the unknown-option trade-off", () => {
    expect(shellWrites("ffmpeg -i in.mp4 -color_trc bt709 -color_primaries bt709 -colorspace bt709 -color_range tv gen/out.mp4", "/repo")).toEqual(["/repo/gen/out.mp4"]);
    expect(shellWrites("ffmpeg -i in.mp4 -progress gen/progress.txt gen/out.mp4", "/repo")).toEqual(["/repo/gen/progress.txt", "/repo/gen/out.mp4"]);
    // An option absent from the value table has its bare value counted as an output:
    // over-counting in the fail-closed direction, so new options need a table entry.
    expect(shellWrites("ffmpeg -i in.mp4 -some_future_option bt709 gen/out.mp4", "/repo")).toEqual(["/repo/bt709", "/repo/gen/out.mp4"]);
  });
});
