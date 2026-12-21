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

describe("shellWrites audio and video tools", () => {
  it("counts the file an audio or video tool writes and not a read-only or query run, as shellWrites is specified to count every file a shell command line writes", () => {
    expect(shellWrites("ffmpeg -i in.mp4 out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("ffmpeg -y -i in.mp4 -c:v libx264 -crf 18 -preset slow out.mkv", "/repo")).toEqual(["/repo/out.mkv"]);
    expect(shellWrites("ffmpeg -i a.mp4 -i b.mp3 -map 0:v -map 1:a -shortest out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("ffmpeg -ss 10 -i in.mp4 -t 5 -vf scale=640:360 clip.mp4", "/repo")).toEqual(["/repo/clip.mp4"]);
    expect(shellWrites("ffmpeg -i in.wav -b:a 192k out.mp3", "/repo")).toEqual(["/repo/out.mp3"]);
    expect(shellWrites("ffmpeg -i in.mp4 -vn audio.m4a", "/repo")).toEqual(["/repo/audio.m4a"]);
    expect(shellWrites("ffmpeg -i in.mp4 -an -c:v copy silent.mp4", "/repo")).toEqual(["/repo/silent.mp4"]);
    expect(shellWrites("ffmpeg -i in.mp4 frame%04d.png", "/repo")).toEqual(["/repo/frame%04d.png"]);
    expect(shellWrites("ffmpeg -i in.mp4 -f null -", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -i in.mp4 -f null /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -hide_banner -i in.mp4 out.webm", "/repo")).toEqual(["/repo/out.webm"]);
    expect(shellWrites("ffmpeg -i in.mp4 -progress progress.txt out.mp4", "/repo")).toEqual(["/repo/progress.txt","/repo/out.mp4"]);
    expect(shellWrites("ffmpeg -i in.mp4 -passlogfile passlog -pass 1 out.mp4", "/repo")).toEqual(["/repo/passlog","/repo/out.mp4"]);
    expect(shellWrites("ffmpeg -h", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -version", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -encoders", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -formats", "/repo")).toEqual([]);
    expect(shellWrites("avconv -i in.avi out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("ffprobe in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("ffprobe -show_format -show_streams in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("ffplay in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("mediainfo in.mkv", "/repo")).toEqual([]);
    expect(shellWrites("soxi in.wav", "/repo")).toEqual([]);
    expect(shellWrites("mkvinfo in.mkv", "/repo")).toEqual([]);
    expect(shellWrites("sox in.wav out.mp3", "/repo")).toEqual(["/repo/out.mp3"]);
    expect(shellWrites("sox in.wav out.wav trim 0 10", "/repo")).toEqual(["/repo/out.wav"]);
    expect(shellWrites("sox -v 0.5 in.wav out.wav gain -n", "/repo")).toEqual(["/repo/out.wav"]);
    expect(shellWrites("sox in1.wav in2.wav mixed.wav", "/repo")).toEqual(["/repo/mixed.wav"]);
    expect(shellWrites("sox -n tone.wav synth 3 sine 440", "/repo")).toEqual(["/repo/tone.wav"]);
    expect(shellWrites("sox --help", "/repo")).toEqual([]);
    expect(shellWrites("sox --version", "/repo")).toEqual([]);
    expect(shellWrites("rec take.wav", "/repo")).toEqual(["/repo/take.wav"]);
    expect(shellWrites("arecord -d 5 -f cd voice.wav", "/repo")).toEqual(["/repo/voice.wav"]);
    expect(shellWrites("arecord -r 48000 -c 2 -t wav voice.wav", "/repo")).toEqual(["/repo/voice.wav"]);
    expect(shellWrites("aplay in.wav", "/repo")).toEqual([]);
    expect(shellWrites("play in.wav", "/repo")).toEqual([]);
    expect(shellWrites("pw-record voice.wav", "/repo")).toEqual(["/repo/voice.wav"]);
    expect(shellWrites("lame in.wav out.mp3", "/repo")).toEqual(["/repo/out.mp3"]);
    expect(shellWrites("lame -b 320 in.wav out.mp3", "/repo")).toEqual(["/repo/out.mp3"]);
    expect(shellWrites("lame --preset extreme in.wav", "/repo")).toEqual(["/repo/in.mp3"]);
    expect(shellWrites("lame --help", "/repo")).toEqual([]);
    expect(shellWrites("opusenc in.wav out.opus", "/repo")).toEqual(["/repo/out.opus"]);
    expect(shellWrites("opusenc --bitrate 128 in.wav out.opus", "/repo")).toEqual(["/repo/out.opus"]);
    expect(shellWrites("flac in.wav", "/repo")).toEqual(["/repo/in.flac"]);
    expect(shellWrites("flac -o out.flac in.wav", "/repo")).toEqual(["/repo/out.flac"]);
    expect(shellWrites("flac -d in.flac", "/repo")).toEqual(["/repo/in.wav"]);
    expect(shellWrites("flac -d -o out.wav in.flac", "/repo")).toEqual(["/repo/out.wav"]);
    expect(shellWrites("flac -t in.flac", "/repo")).toEqual([]);
    expect(shellWrites("flac --test in.flac", "/repo")).toEqual([]);
    expect(shellWrites("oggenc in.wav", "/repo")).toEqual(["/repo/in.ogg"]);
    expect(shellWrites("oggenc -q 6 -o out.ogg in.wav", "/repo")).toEqual(["/repo/out.ogg"]);
    expect(shellWrites("oggenc --help", "/repo")).toEqual([]);
    expect(shellWrites("metaflac --set-tag=TITLE=Song in.flac", "/repo")).toEqual(["/repo/in.flac"]);
    expect(shellWrites("metaflac --show-tag=TITLE in.flac", "/repo")).toEqual([]);
    expect(shellWrites("metaflac --list in.flac", "/repo")).toEqual([]);
    expect(shellWrites("vorbiscomment -t TITLE=Song in.ogg", "/repo")).toEqual(["/repo/in.ogg"]);
    expect(shellWrites("vorbiscomment -l in.ogg", "/repo")).toEqual([]);
    expect(shellWrites("id3v2 -t Song -a Artist in.mp3", "/repo")).toEqual(["/repo/in.mp3"]);
    expect(shellWrites("id3v2 -l in.mp3", "/repo")).toEqual([]);
    expect(shellWrites("eyeD3 --title Song in.mp3", "/repo")).toEqual(["/repo/in.mp3"]);
    expect(shellWrites("AtomicParsley in.m4a --title Song --overWrite", "/repo")).toEqual(["/repo/in.m4a"]);
    expect(shellWrites("AtomicParsley in.m4a -t", "/repo")).toEqual([]);
    expect(shellWrites("HandBrakeCLI -i in.mkv -o out.mp4 --preset 'Fast 1080p30'", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("HandBrakeCLI --preset-list", "/repo")).toEqual([]);
    expect(shellWrites("HandBrakeCLI -i in.mkv --scan", "/repo")).toEqual([]);
    expect(shellWrites("mkvmerge -o out.mkv in.mp4 subs.srt", "/repo")).toEqual(["/repo/out.mkv"]);
    expect(shellWrites("mkvmerge --title Movie -o out.mkv in.mkv", "/repo")).toEqual(["/repo/out.mkv"]);
    expect(shellWrites("mkvmerge --identify in.mkv", "/repo")).toEqual([]);
    expect(shellWrites("mkvmerge --list-types", "/repo")).toEqual([]);
    expect(shellWrites("mkvpropedit in.mkv --edit info --set title=Movie", "/repo")).toEqual(["/repo/in.mkv"]);
    expect(shellWrites("mkvextract in.mkv tracks 0:video.h264 1:audio.aac", "/repo")).toEqual(["/repo/video.h264","/repo/audio.aac"]);
    expect(shellWrites("mkvextract in.mkv chapters chapters.xml", "/repo")).toEqual(["/repo/chapters.xml"]);
    expect(shellWrites("mencoder in.avi -o out.avi -ovc lavc -oac mp3lame", "/repo")).toEqual(["/repo/out.avi"]);
    expect(shellWrites("yt-dlp https://example.com/watch?v=1", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("yt-dlp -o '%(title)s.%(ext)s' https://example.com/v", "/repo")).toEqual(["/repo/%(title)s.%(ext)s"]);
    expect(shellWrites("yt-dlp -P downloads https://example.com/v", "/repo")).toEqual(["/repo/downloads"]);
    expect(shellWrites("yt-dlp -f bestaudio -x --audio-format mp3 https://example.com/v", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("yt-dlp --download-archive seen.txt https://example.com/v", "/repo")).toEqual(["/repo/seen.txt","/repo"]);
    expect(shellWrites("yt-dlp -j https://example.com/v", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp -F https://example.com/v", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --simulate https://example.com/v", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --get-url https://example.com/v", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --version", "/repo")).toEqual([]);
    expect(shellWrites("youtube-dl -o out.mp4 https://example.com/v", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("streamlink https://example.com/live best -o out.ts", "/repo")).toEqual(["/repo/out.ts"]);
    expect(shellWrites("streamlink --record out.ts https://example.com/live best", "/repo")).toEqual(["/repo/out.ts"]);
    expect(shellWrites("streamlink https://example.com/live best", "/repo")).toEqual([]);
    expect(shellWrites("streamlink --json https://example.com/live", "/repo")).toEqual([]);
    expect(shellWrites("mpv in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("mpv --record-file=out.mkv https://example.com/live", "/repo")).toEqual(["/repo/out.mkv"]);
    expect(shellWrites("mpv --stream-record out.ts in.mp4", "/repo")).toEqual(["/repo/out.ts"]);
    expect(shellWrites("mpv --help", "/repo")).toEqual([]);
    expect(shellWrites("mpv --version", "/repo")).toEqual([]);
    expect(shellWrites("vlc in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("vlc in.mp4 --sout '#transcode{vcodec=h264}:std{access=file,dst=out.mp4}'", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("cvlc in.mp4 --sout file/ts:out.ts", "/repo")).toEqual(["/repo/out.ts"]);
    expect(shellWrites("vlc --help", "/repo")).toEqual([]);
    expect(shellWrites("vlc --version", "/repo")).toEqual([]);
    expect(shellWrites("mplayer in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("mplayer -dumpstream -dumpfile out.ts https://example.com/live", "/repo")).toEqual(["/repo/out.ts"]);
    expect(shellWrites("mplayer -vo x11 in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("whisper talk.mp3", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("whisper talk.mp3 --model small --output_dir transcripts", "/repo")).toEqual(["/repo/transcripts"]);
    expect(shellWrites("whisper --help", "/repo")).toEqual([]);
    expect(shellWrites("whisper-cli -m model.bin -f talk.wav -of transcript -otxt", "/repo")).toEqual(["/repo/transcript"]);
    expect(shellWrites("demucs song.mp3", "/repo")).toEqual(["/repo/separated"]);
    expect(shellWrites("demucs -o stems song.mp3", "/repo")).toEqual(["/repo/stems"]);
    expect(shellWrites("demucs --list-models", "/repo")).toEqual([]);
    expect(shellWrites("spleeter separate -o output song.mp3", "/repo")).toEqual(["/repo/output"]);
    expect(shellWrites("spleeter separate song.mp3", "/repo")).toEqual(["/repo/output"]);
    expect(shellWrites("audacity project.aup3", "/repo")).toEqual(["/repo/project.aup3"]);
    expect(shellWrites("audacity --help", "/repo")).toEqual([]);
    expect(shellWrites("kdenlive project.kdenlive", "/repo")).toEqual(["/repo/project.kdenlive"]);
    expect(shellWrites("shotcut project.mlt", "/repo")).toEqual(["/repo/project.mlt"]);
    expect(shellWrites("openshot-qt project.osp", "/repo")).toEqual(["/repo/project.osp"]);
    expect(shellWrites("pitivi project.xges", "/repo")).toEqual(["/repo/project.xges"]);
    expect(shellWrites("aegisub subs.ass", "/repo")).toEqual(["/repo/subs.ass"]);
    expect(shellWrites("ardour8 session.ardour", "/repo")).toEqual(["/repo/session.ardour"]);
    expect(shellWrites("lmms song.mmpz", "/repo")).toEqual(["/repo/song.mmpz"]);
    expect(shellWrites("blender scene.blend", "/repo")).toEqual(["/repo/scene.blend"]);
    expect(shellWrites("blender -b scene.blend -o frames/ -f 1", "/repo")).toEqual(["/repo/scene.blend","/repo/frames"]);
    expect(shellWrites("ffmpegthumbnailer -i in.mp4 -o thumb.jpg -s 320", "/repo")).toEqual(["/repo/thumb.jpg"]);
    expect(shellWrites("wf-recorder -f screencast.mp4", "/repo")).toEqual(["/repo/screencast.mp4"]);
    expect(shellWrites("gpu-screen-recorder -o replay.mp4", "/repo")).toEqual(["/repo/replay.mp4"]);
    expect(shellWrites("gst-launch-1.0 filesrc location=in.mp4 ! filesink location=out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("gst-launch-1.0 videotestsrc ! x264enc ! mp4mux ! filesink location=out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("gst-inspect-1.0 filesink", "/repo")).toEqual([]);
    expect(shellWrites("mp4fragment in.mp4 out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("mp4encrypt --method MPEG-CENC in.mp4 out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("mp4dash --output-dir dash in.mp4", "/repo")).toEqual(["/repo/dash"]);
    expect(shellWrites("packager in=in.mp4,stream=video,out=video.mp4", "/repo")).toEqual(["/repo/video.mp4"]);
    expect(shellWrites("MP4Box -add in.h264 -out out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("MP4Box -info in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 ffmpeg -i in.mp4 out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
    expect(shellWrites("sudo ffmpeg -i gen/in.mp4 gen/out.mp4", "/repo")).toEqual(["/repo/gen/out.mp4"]);
    expect(shellWrites("cd sub && ffmpeg -i in.mp4 out.mp4", "/repo")).toEqual(["/repo/sub/out.mp4"]);
    expect(shellWrites("cat in.mp4", "/repo")).toEqual([]);
    expect(shellWrites("ls media", "/repo")).toEqual([]);
    expect(shellWrites("echo hi", "/repo")).toEqual([]);
  });

  it("counts nothing for a command named after an Object.prototype member, as shellWrites is specified to count every file a shell command line writes", () => {
    expect(shellWrites("toString out.txt", "/repo")).toEqual([]);
    expect(shellWrites("constructor out.txt", "/repo")).toEqual([]);
    expect(shellWrites("hasOwnProperty out.txt", "/repo")).toEqual([]);
    expect(shellWrites("/usr/bin/toString out.txt", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -i in.mp4 out.mp4", "/repo")).toEqual(["/repo/out.mp4"]);
  });
});
