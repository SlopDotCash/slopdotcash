const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** @throws {never} */
export function initialOf(name: string): string {
  for (const { segment } of graphemes.segment(name.trimStart())) return segment;
  return "";
}
