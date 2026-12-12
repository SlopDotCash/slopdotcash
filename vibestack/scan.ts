// How a spec's lines and any source text are read: shared by the parser (parse.ts) and the studio's page, so it imports nothing.

/** What one line of a spec is: a story or rule heading, a fence that opens or closes, a line inside a fence, or prose. */
export type LineKind = "story" | "rule" | "open" | "open quint" | "close" | "quint" | "fenced" | "prose";

/**
 * The ATX heading a line is, as a Markdown viewer reads it: up to three spaces of indent, one to six `#`, then a
 * space, a tab or the end of the line, and a closing run of `#`s after a space or tab is no part of the title.
 * Four spaces of indent is an indented code block, and `##Story` is prose, to a viewer and here alike.
 */
export function headingOf(line: string): { level: number; title: string } | undefined {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/.exec(line);
  if (!match) return undefined;
  const written = (match[2] ?? "").trim();
  const title = /^#+$/.test(written) ? "" : written.replace(/[ \t]+#+$/, "").trim();
  return { level: match[1]!.length, title };
}

/**
 * Every line of a spec with what it is. A fence of any kind (``` or ~~~, of any length) closes only with a fence of
 * the same character at least as long and nothing after it; `##` and `###` inside a fence are not headings. A fence
 * indented four spaces or more is no fence to a Markdown viewer, which reads it as an indented code block, so it
 * neither opens nor closes one here: an indented example stays prose instead of running as Quint. A story or rule
 * heading is read in every ATX form a viewer reads ({@link headingOf}), so the story a reviewer sees is the story
 * the tools key.
 */
export function scanSpec(text: string): { text: string; kind: LineKind }[] {
  let fence: { mark: string; quint: boolean } | undefined;
  return text.split("\n").map((text) => {
    const marker = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence && marker && marker[1][0] === fence.mark[0] && marker[1].length >= fence.mark.length && !marker[2].trim()) {
      fence = undefined;
      return { text, kind: "close" };
    }
    if (fence) return { text, kind: fence.quint ? "quint" : "fenced" };
    if (marker && (marker[1][0] === "~" || !marker[2].includes("`"))) {
      fence = { mark: marker[1], quint: marker[2].trim().split(/\s+/)[0] === "quint" };
      return { text, kind: fence.quint ? "open quint" : "open" };
    }
    const level = headingOf(text)?.level;
    return { text, kind: level === 2 ? "story" : level === 3 ? "rule" : "prose" };
  });
}

/**
 * `text` with `\r\n` read as `\n`, or a refusal naming the file and line if it holds NUL or a line break other than
 * `\n`. Quint, TypeScript, Dafny and these tools do not all agree on where a line ends at `\r`, `\v`, `\f`, U+0085,
 * U+2028 or U+2029, so a reviewer could see lines that differ from what a compiler reads, and prose could end a
 * comment early. No source needs NUL.
 */
export function plainText(file: string, text: string): string {
  const plain = text.replace(/\r\n/g, "\n");
  const lineOf = (at: number) => plain.slice(0, at).split("\n").length;
  const nul = plain.indexOf("\0");
  if (nul >= 0) throw new Error(`${file}:${lineOf(nul)}: NUL characters are not allowed`);
  const odd = plain.search(/[\r\v\f\u0085\u2028\u2029]/);
  if (odd >= 0) throw new Error(`${file}:${lineOf(odd)}: line breaks other than \\n are not allowed; save the file with plain line endings`);
  return plain;
}
