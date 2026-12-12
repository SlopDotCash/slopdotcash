import { expect, it } from "vitest";
import { createWavFixture, extractWavTranscriptTag } from "../fixtures.ts";

it("does not read a partial transcript from a truncated WAV tag", () => {
  const wav = createWavFixture({ transcriptTag: "hello world transcript" });
  expect(extractWavTranscriptTag(wav)).toBe("hello world transcript");
  expect(extractWavTranscriptTag(wav.subarray(0, wav.length - 5))).toBeUndefined();
  expect(extractWavTranscriptTag(wav.subarray(0, wav.length - 15))).toBeUndefined();
  expect(extractWavTranscriptTag(createWavFixture())).toBeUndefined();
});
