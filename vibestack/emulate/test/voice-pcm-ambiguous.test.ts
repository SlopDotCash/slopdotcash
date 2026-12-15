import { describe, expect, it } from "vitest";
import { createVoiceTranscriptMap } from "../fixtures.ts";

describe("voice transcript map", () => {
  it("transcribes PCM two transcripts share as neither, while each WAV still names its own", () => {
    const voice = createVoiceTranscriptMap();
    const sameTone = { durationMs: 100, sampleRate: 16_000, frequencyHz: 440 };
    const alpha = voice.register("alpha", sameTone);
    const beta = voice.register("beta", sameTone);
    expect(alpha.pcm.equals(beta.pcm)).toBe(true);
    expect(voice.transcribe(alpha.pcm)).toBeUndefined();
    expect(voice.transcribe(alpha.wav)).toBe("alpha");
    expect(voice.transcribe(beta.wav)).toBe("beta");
  });

  it("still transcribes PCM only one transcript has", () => {
    const voice = createVoiceTranscriptMap();
    const gamma = voice.register("gamma", { durationMs: 100, sampleRate: 16_000, frequencyHz: 330 });
    expect(voice.transcribe(gamma.pcm)).toBe("gamma");
    voice.clear();
    expect(voice.transcribe(gamma.pcm)).toBeUndefined();
  });
});
