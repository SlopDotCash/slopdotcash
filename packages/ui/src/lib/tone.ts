import type { Tone } from "../../gen/designSystem.ts";

// spec/designSystem/index.md, "Each tone is a role that is readable as text"
export const tones = {
  Neutral: { text: "text-muted-foreground", fill: "bg-muted-foreground", alert: "neutral" },
  Emphasis: { text: "text-primary", fill: "bg-primary", alert: "neutral" },
  Positive: { text: "text-ok", fill: "bg-ok", alert: "ok" },
  Caution: { text: "text-warn", fill: "bg-warn", alert: "warn" },
  Negative: { text: "text-destructive", fill: "bg-destructive", alert: "destructive" },
  Notice: { text: "text-info", fill: "bg-info", alert: "info" },
} as const satisfies Record<Tone, { text: string; fill: string; alert: string }>;

const recordedTone = (tone: string): string => tone.trim().toLowerCase().replace(/[ _-]/gu, "");
const tonesByRecordedName: Readonly<Record<string, Tone>> = Object.fromEntries(
  (Object.keys(tones) as Tone[]).map((tone) => [recordedTone(tone), tone]),
);

/** @throws {never} */
export function toneFor(tone: string): (typeof tones)[Tone] | undefined {
  const recorded = tonesByRecordedName[recordedTone(tone)];
  return recorded === undefined ? undefined : tones[recorded];
}
