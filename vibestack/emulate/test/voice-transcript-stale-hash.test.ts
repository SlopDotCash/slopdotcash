import { describe, expect, it } from "vitest";
import { createVoiceTranscriptMap } from "../fixtures.ts";

describe("voice transcript map re-register", () => {
  it("drops the previous PCM hash for the same transcript", () => {
    const map = createVoiceTranscriptMap();
    const first = map.register("hello", { frequencyHz: 220, durationMs: 100 });
    const second = map.register("hello", { frequencyHz: 440, durationMs: 300 });
    expect(second.pcmHash).not.toBe(first.pcmHash);
    expect(map.transcribe(first.pcm)).toBeUndefined();
    expect(map.transcribe(second.pcm)).toBe("hello");
  });
});
