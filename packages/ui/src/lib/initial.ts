const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const nothingVisible = /^(?:[\p{M}\p{Cf}\s\u2800\u3164\uffa0]|\u115f|\u1160)+$/u;

/** @throws {never} */
export function initialOf(name: string): string {
  for (const { segment } of graphemes.segment(name)) {
    if (!nothingVisible.test(segment)) return segment;
  }
  return "";
}
