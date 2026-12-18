const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const invisible = /^[\s\p{Cf}\p{Mn}\u2800\u3164\uffa0]+$/u;

/** @throws {never} */
export function initialOf(name: string): string {
  for (const { segment } of graphemes.segment(name)) if (!invisible.test(segment)) return segment;
  return "";
}
