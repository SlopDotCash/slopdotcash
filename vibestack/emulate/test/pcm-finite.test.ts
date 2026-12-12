import { expect, it } from "vitest";
import { createWavFixture, pcm16Tone } from "../fixtures.ts";

it("refuses a tone whose frequency or amplitude is not finite instead of generating silence", () => {
  expect(() => pcm16Tone({ frequencyHz: Number.NaN })).toThrow("frequencyHz must be a finite number");
  expect(() => pcm16Tone({ frequencyHz: Number.POSITIVE_INFINITY })).toThrow("frequencyHz must be a finite number");
  expect(() => pcm16Tone({ amplitude: Number.NaN })).toThrow("amplitude must be a finite number");
  expect(() => createWavFixture({ amplitude: Number.NEGATIVE_INFINITY })).toThrow("amplitude must be a finite number");
  expect(pcm16Tone({ durationMs: 10 }).some((byte) => byte !== 0)).toBe(true);
  expect(pcm16Tone({ durationMs: 10, frequencyHz: 0 }).every((byte) => byte === 0)).toBe(true);
});
