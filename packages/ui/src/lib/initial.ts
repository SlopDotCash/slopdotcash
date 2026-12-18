const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// Whitespace, combining marks, and control/format characters (zero-width
// space, BOM, bidi controls) show nothing on their own.
const invisible = /[\s\p{M}\p{Cc}\p{Cf}]/u;

/** @throws {never} */
export function initialOf(name: string): string {
  for (const { segment } of graphemes.segment(name)) {
    if ([...segment].some((char) => !invisible.test(char))) return segment;
  }
  return "";
}
