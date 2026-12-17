const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** @throws {never} */
export function initialOf(name: string): string {
  // Leading whitespace is not an initial: a name saved with a stray
  // space would otherwise show a blank avatar fallback.
  for (const { segment } of graphemes.segment(name.trimStart())) return segment;
  return "";
}
