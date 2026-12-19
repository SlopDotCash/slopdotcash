const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** @throws {never} */
export function initialOf(name: string): string {
  for (const { segment } of graphemes.segment(name)) {
    if (segment.trim() !== "") return segment;
  }
  return "";
}
