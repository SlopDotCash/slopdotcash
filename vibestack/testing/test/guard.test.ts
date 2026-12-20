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

// Option spellings follow the tools' own documentation: lilypond -o/--output for the score it
// writes, the format suffix added, and a PDF named for the input by default
// (https://lilypond.org/doc/v2.24/Documentation/usage/command_002dline-usage.html), musicxml2ly
// -o and its default .ly name beside the input
// (https://LilyPond.org/doc/v2.25/Documentation/usage/invoking-musicxml2ly.html), abc2midi -o and
// its per-tune <stem>N.mid default (https://man.archlinux.org/man/abc2midi.1.en.txt), abcm2ps -O
// and its Out.ps default, -O- for stdout and -O= for the source-derived name
// (https://manpages.org/abcm2ps), musescore -o/--export-to switching to converter mode
// (https://man.archlinux.org/man/mscore.1.en.txt), timidity -Ow with -o for the WAVE file
// (https://wiki.archlinux.org/title/Timidity%2B%2B), fluidsynth -F/--fast-render for the rendered
// audio file and -o for a setting (https://man.archlinux.org/man/fluidsynth.1.en), midicsv/csvmidi
// infile outfile with stdout when no outfile is given (https://fourmilab.ch/webtools/midicsv/),
// demucs -o/--out defaulting to the separated directory
// (https://deepwiki.com/sakemin/demucs_batch-multigpu/2.1-command-line-interface), spleeter
// separate -o for the output directory (https://hub.docker.com/r/deezer/spleeter), whisper
// --output_dir/--output_format (https://clearabout.ai/guides/how-to-transcribe-audio-with-whisper),
// piper --output_file/--output_dir with a spelled --model
// (https://raw.githubusercontent.com/OHF-Voice/piper1-gpl/v1.8.0/src/piper/__main__.py), and
// sndfile-convert input output (https://manpages.ubuntu.com/manpages/jammy/man1/sndfile-convert.1.html).
describe("shellWrites music, MIDI and speech tools (spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\")", () => {
  it("counts the file a music, MIDI or speech tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo hi > gen/out.txt", ["/repo/gen/out.txt"]],
    ["echo hi | tee gen/out.txt", ["/repo/gen/out.txt"]],
    ["lilypond -o gen/score gen/score.ly", ["/repo/gen/score"]],
    ["lilypond --output=gen/score --pdf gen/score.ly", ["/repo/gen/score"]],
    ["lilypond gen/score.ly", ["/repo/score.pdf"]],
    ["lilypond --png gen/score.ly", ["/repo/score.png"]],
    ["lilypond -f svg gen/score.ly", ["/repo/score.svg"]],
    ["lilypond -O size -dno-point-and-click gen/score.ly", ["/repo/score.pdf"]],
    ["lilypond --log-file=gen/lily.log -o gen/score gen/score.ly", ["/repo/gen/score", "/repo/gen/lily.log"]],
    ["lilypond-book --output=gen/book gen/doc.lytex", ["/repo/gen/book"]],
    ["convert-ly -e gen/score.ly", ["/repo/gen/score.ly"]],
    ["convert-ly --from=2.24.0 gen/score.ly", []],
    ["musicxml2ly -o gen/score.ly gen/score.xml", ["/repo/gen/score.ly"]],
    ["musicxml2ly gen/score.xml", ["/repo/gen/score.ly"]],
    ["musicxml2ly -o - gen/score.xml", []],
    ["midi2ly gen/song.mid", ["/repo/gen/song.ly"]],
    ["abc2ly -o gen/tune.ly gen/tune.abc", ["/repo/gen/tune.ly"]],
    ["abc2midi gen/tune.abc -o gen/tune.mid", ["/repo/gen/tune.mid"]],
    ["abc2midi gen/tune.abc", ["/repo"]],
    ["abc2midi -c gen/tune.abc", []],
    ["abcm2ps gen/tune.abc -O gen/tune.ps", ["/repo/gen/tune.ps"]],
    ["abcm2ps gen/tune.abc", ["/repo/Out.ps"]],
    ["abcm2ps gen/tune.abc -O-", []],
    ["abcm2ps gen/tune.abc -O=", ["/repo/gen/tune.ps"]],
    ["abcm2ps -o gen/tune.ps gen/tune.abc", ["/repo/Out.ps"]],
    ["abc2abc gen/tune.abc", []],
    ["musescore -o gen/score.pdf gen/score.mscz", ["/repo/gen/score.pdf"]],
    ["mscore --export-to gen/song.mp3 gen/song.mscz", ["/repo/gen/song.mp3"]],
    ["musescore gen/score.mscz", []],
    ["musescore -j gen/job.json", []],
    ["musescore --score-meta gen/score.mscz", []],
    ["xvfb-run -a -e gen/xvfb.err musescore -o gen/score.pdf gen/score.mscz", ["/repo/gen/xvfb.err", "/repo/gen/score.pdf"]],
    ["verovio -o gen/score.svg gen/score.mei", ["/repo/gen/score.svg"]],
    ["verovio gen/score.mei", []],
    ["timidity -Ow -o gen/song.wav gen/song.mid", ["/repo/gen/song.wav"]],
    ["timidity -Ow gen/song.mid", ["/repo"]],
    ["timidity gen/song.mid", []],
    ["timidity -iA", []],
    ["timidity -Os -o gen/song.wav gen/song.mid", []],
    ["fluidsynth -F gen/song.wav gen/piano.sf2 gen/song.mid", ["/repo/gen/song.wav"]],
    ["fluidsynth --fast-render=gen/song.wav -O s16 -r 44100 gen/piano.sf2 gen/song.mid", ["/repo/gen/song.wav"]],
    ["fluidsynth -o synth.cpu-cores=4 gen/piano.sf2 gen/song.mid", []],
    ["fluidsynth -a file gen/piano.sf2 gen/song.mid", ["/repo/fluidsynth.wav"]],
    ["fluidsynth gen/piano.sf2", []],
    ["csound -o gen/piece.wav gen/piece.csd", ["/repo/gen/piece.wav"]],
    ["csound -o dac gen/piece.csd", []],
    ["csound gen/piece.csd", []],
    ["faust -o gen/osc.cpp gen/osc.dsp", ["/repo/gen/osc.cpp"]],
    ["faust gen/osc.dsp", []],
    ["faust -svg gen/osc.dsp", ["/repo/gen/osc-svg"]],
    ["lmms --render gen/song.mmp --output gen/song.wav", ["/repo/gen/song.wav"]],
    ["lmms gen/song.mmp", []],
    ["openmpt123 --render gen/song.xm", ["/repo"]],
    ["openmpt123 gen/song.xm", []],
    ["pvanal gen/voice.wav gen/voice.pv", ["/repo/gen/voice.pv"]],
    ["sndinfo gen/voice.wav", []],
    ["midicsv gen/song.mid gen/song.csv", ["/repo/gen/song.csv"]],
    ["midicsv gen/song.mid", []],
    ["csvmidi gen/song.csv gen/song.mid", ["/repo/gen/song.mid"]],
    ["arecordmidi -p 20:0 gen/capture.mid", ["/repo/gen/capture.mid"]],
    ["aplaymidi -p 20:0 gen/song.mid", []],
    ["amidi -p hw:1,0 --receive=gen/patch.syx", ["/repo/gen/patch.syx"]],
    ["amidi -p hw:1,0 --send=gen/patch.syx", []],
    ["arecord -d 5 -f cd gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["arecord -l", []],
    ["aplay gen/voice.wav", []],
    ["pw-record gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["pw-cat --record gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["pw-cat --playback gen/voice.wav", []],
    ["parec --file-format=wav gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["pacat --record gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["pacat gen/voice.wav", []],
    ["sndfile-convert gen/in.wav gen/out.flac", ["/repo/gen/out.flac"]],
    ["sndfile-info gen/in.wav", []],
    ["audiowaveform -i gen/song.wav -o gen/song.dat", ["/repo/gen/song.dat"]],
    ["essentia_streaming_extractor_music gen/song.mp3 gen/song.json", ["/repo/gen/song.json"]],
    ["aubio pitch gen/song.wav", []],
    ["fpcalc gen/song.mp3", []],
    ["demucs -o gen/stems gen/song.mp3", ["/repo/gen/stems"]],
    ["demucs gen/song.mp3", ["/repo/separated"]],
    ["demucs --list-models", []],
    ["spleeter separate -i gen/song.mp3 -o gen/stems", ["/repo/gen/stems"]],
    ["spleeter separate -i gen/song.mp3", []],
    ["basic-pitch gen/midi gen/song.wav", ["/repo/gen/midi"]],
    ["audio-separator --output_dir gen/stems gen/song.mp3", ["/repo/gen/stems"]],
    ["audio-separator gen/song.mp3", ["/repo"]],
    ["whisper gen/talk.wav --output_dir gen/text --output_format txt", ["/repo/gen/text"]],
    ["whisper gen/talk.wav --output_format txt", ["/repo/talk.txt"]],
    ["whisper gen/talk.wav --model base", ["/repo"]],
    ["whisper-cli -m gen/model.bin -f gen/talk.wav -otxt", ["/repo/gen/talk.txt"]],
    ["whisper-cli -m gen/model.bin -f gen/talk.wav -of gen/transcript -osrt", ["/repo/gen/transcript"]],
    ["whisper-cli -m gen/model.bin -f gen/talk.wav", []],
    ["vosk-transcriber -i gen/talk.wav -o gen/talk.txt", ["/repo/gen/talk.txt"]],
    ["deepspeech --model gen/model.pbmm --audio gen/talk.wav", []],
    ["espeak-ng -w gen/voice.wav -v en hello", ["/repo/gen/voice.wav"]],
    ["espeak-ng -v en hello", []],
    ["espeak-ng --stdout hello", []],
    ["pico2wave -w gen/voice.wav -l en-US hello", ["/repo/gen/voice.wav"]],
    ["flite -t hello -o gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["flite gen/text.txt gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["flite -t hello", []],
    ["text2wave gen/text.txt -o gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["festival --tts gen/text.txt", []],
    ["say -o gen/voice.aiff -v Samantha hello", ["/repo/gen/voice.aiff"]],
    ["say gen/notes.txt", []],
    ["say -o gen/notes.txt hello", []],
    ["spd-say -o espeak-ng hello", []],
    ["piper --model gen/voice.onnx --output_file gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["piper --model gen/voice.onnx --output_dir gen/voices", ["/repo/gen/voices"]],
    ["piper --model gen/voice.onnx --output_raw", []],
    ["piper gen/notes.txt", []],
    ["tts --text hello --model_name tts_models/en/ljspeech/tacotron2-DDC --out_path gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["tts gen/notes.txt", []],
    ["edge-tts --text hello --write-media gen/voice.mp3 --write-subtitles gen/voice.vtt", ["/repo/gen/voice.mp3", "/repo/gen/voice.vtt"]],
    ["edge-tts --list-voices", []],
    ["gtts-cli hello -o gen/voice.mp3", ["/repo/gen/voice.mp3"]],
    ["sherpa-onnx-offline-tts --vits-model=gen/voice.onnx --output-filename=gen/voice.wav hello", ["/repo/gen/voice.wav"]],
    ["conda run -n music demucs -o gen/stems gen/song.mp3", ["/repo/gen/stems"]],
    ["timeout 3600 whisper gen/talk.wav --output_dir gen/text", ["/repo/gen/text"]],
    ["python3 musicxml2ly.py -o gen/score.ly gen/score.xml", ["/repo/gen/score.ly"]],
    ["pnpm run render", []],
    ["lilypond --help", []],
    ["demucs --dry-run -o gen/stems gen/song.mp3", []],
    ["lilypond -o $OUT gen/score.ly", []],
    ["midicsv gen/song.mid https://example.com/song.csv", []],
    ["espeak-ng -w - hello", []],
    ["constructor -o gen/score gen/score.ly", []],
    ["toString -w gen/voice.wav", []],
    ["__proto__ gen/song.mid", []],
    ["hasOwnProperty gen/song.mid gen/song.csv", []],
    ["lilypond --constructor gen/score gen/score.ly", ["/repo/score.pdf"]],
    ["espeak-ng --toString gen/voice.wav hello", []],
    ["ardour8 gen/session.ardour", []],
    ["reaper -renderproject gen/song.rpp", []],
    ["audacity gen/song.wav", []],
    ["mixxx", []],
    ["chuck gen/piece.ck", []],
    ["sclang gen/piece.scd", []],
    ["praat --run gen/analyse.praat", []],
    ["frescobaldi gen/score.ly", []],
    ["hetro gen/voice.wav gen/voice.het", ["/repo/gen/voice.het"]],
    ["lpanal gen/voice.wav gen/voice.lpc", ["/repo/gen/voice.lpc"]],
    ["cvanal gen/voice.wav gen/voice.cv", ["/repo/gen/voice.cv"]],
    ["dnoise gen/noisy.wav gen/clean.wav", ["/repo/gen/clean.wav"]],
    ["makecsd gen/piece.orc gen/piece.sco gen/piece.csd", ["/repo/gen/piece.csd"]],
    ["sndfile-salvage gen/broken.wav gen/fixed.wav", ["/repo/gen/fixed.wav"]],
    ["sndfile-deinterleave gen/stereo.wav", ["/repo"]],
    ["sndfile-deinterleave", []],
    ["streaming_extractor_music gen/song.mp3 gen/song.json", ["/repo/gen/song.json"]],
    ["essentia_streaming_extractor_freesound gen/song.mp3 gen/song.json", ["/repo/gen/song.json"]],
    ["espeak -w gen/voice.wav hello", ["/repo/gen/voice.wav"]],
    ["rhvoice-test -o gen/voice.wav hello", ["/repo/gen/voice.wav"]],
    ["denemo gen/score.denemo", []], ["rosegarden gen/song.rg", []],
    ["tuxguitar gen/song.tg", []], ["ardour gen/session.ardour", []],
    ["hydrogen gen/song.h2song", []], ["schismtracker gen/song.it", []],
    ["milkytracker gen/song.xm", []], ["furnace gen/song.fur", []],
    ["guitarix gen/preset.gx", []], ["rakarrack gen/preset.rkr", []],
    ["vcvrack gen/patch.vcv", []], ["zynaddsubfx gen/patch.xmz", []],
    ["yoshimi gen/patch.xmz", []], ["amsynth gen/patch.amSynth", []],
    ["scsynth gen/piece.scd", []], ["pd gen/patch.pd", []],
    ["puredata gen/patch.pd", []], ["mimic3 hello", []],
    ["marytts gen/text.txt", []], ["aseqdump -p 20:0", []],
    ["mididump gen/song.mid", []], ["smfinfo gen/song.mid", []],
    ["keyfinder-cli gen/song.mp3", []], ["vamp-simple-host gen/plugin.so gen/song.wav", []],
    ["sonic-visualiser gen/song.wav", []], ["elan gen/talk.eaf", []],
    ["solfege gen/lesson", []], ["guitune gen/song.wav", []],
    ["lingot gen/song.wav", []], ["cmus gen/song.mp3", []],
    ["mocp gen/song.mp3", []], ["ncmpcpp gen/song.mp3", []],
    ["pocketsphinx_continuous gen/talk.wav", []],
    ["edge-tts --text --help --write-media gen/voice.mp3", ["/repo/gen/voice.mp3"]],
    ["edge-tts --text --dry-run --write-media gen/voice.mp3", ["/repo/gen/voice.mp3"]],
    ["edge-tts --text --version --write-media gen/voice.mp3", ["/repo/gen/voice.mp3"]],
    ["edge-tts --text hello --help --write-media gen/voice.mp3", []],
    ["flite -t --help -o gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["whisper --initial_prompt --help gen/talk.wav --output_dir gen/text", ["/repo/gen/text"]],
    ["demucs --mp3 --dry-run -o gen/stems gen/song.mp3", []],
    ["lilypond --pdf --help", []],
    ["lilypond gen/score.ly --help", []],
    ["flite -- --help gen/voice.wav", ["/repo/gen/voice.wav"]],
    ["gtts-cli --help -o gen/voice.mp3", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
