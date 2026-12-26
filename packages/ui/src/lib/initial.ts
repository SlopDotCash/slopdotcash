const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const nothingVisible = /^[\s\p{M}\u200b-\u200d\u2060\ufeff]+$/u;

/** @throws {never} */
export function initialOf(name: string): string {
  for (const { segment } of graphemes.segment(name)) if (!nothingVisible.test(segment)) return segment;
  return "";
}
