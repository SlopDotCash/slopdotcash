export function decodeTomlBasicEscape(slice: string, slashIdx: number): { value: string; next: number; invalid?: boolean } {
  const esc = slice[slashIdx + 1]!;
  const simple: Record<string, string> = { b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };
  if (esc === "u" || esc === "U") {
    const len = esc === "u" ? 4 : 8;
    const hex = slice.slice(slashIdx + 2, slashIdx + 2 + len);
    if (hex.length === len && /^[0-9A-Fa-f]+$/.test(hex)) {
      const code = Number.parseInt(hex, 16);
      if (code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)) {
        return { value: String.fromCodePoint(code), next: slashIdx + 1 + len };
      }
    }
    return { value: "", next: slashIdx + 1, invalid: true };
  }
  if (esc in simple) return { value: simple[esc]!, next: slashIdx + 1 };
  return { value: "", next: slashIdx + 1, invalid: true };
}


export function normalizeTomlMultilineStrings(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "#") {
      while (i < text.length && text[i] !== "\n") out += text[i++];
      i--;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const triple = ch.repeat(3);
      if (text.startsWith(triple, i)) {
        let end = -1;
        if (ch === '"') {
          for (let j = i + 3; j < text.length; j++) {
            if (text[j] === "\\") { j++; continue; }
            if (text.startsWith(triple, j)) { end = j; break; }
          }
        } else {
          end = text.indexOf(triple, i + 3);
        }
        if (end === -1) { out += text.slice(i); break; }
        let runEnd = end;
        while (runEnd < text.length && text[runEnd] === ch) runEnd++;
        const trailing = runEnd - end === 4 || runEnd - end === 5 ? runEnd - end - 3 : 0;
        let value = text.slice(i + 3, end + trailing).replace(/^\r?\n/, "");
        if (ch === '"') {
          value = value.replace(/\\[ \t]*\r?\n[ \t\r\n]*/g, (match, offset: number, whole: string) => {
            let preceding = 0;
            while (whole[offset - 1 - preceding] === "\\") preceding++;
            return preceding % 2 === 1 ? match : "";
          });
          let decoded = "";
          let invalid = false;
          for (let j = 0; j < value.length; j++) {
            if (value[j] === "\\" && j + 1 < value.length) {
              const d = decodeTomlBasicEscape(value, j);
              if (d.invalid) invalid = true;
              decoded += d.value;
              j = d.next;
            } else decoded += value[j];
          }
          value = invalid ? "" : decoded;
        }
        out += JSON.stringify(value.replace(/\r?\n[ \t]*$/, ""));
        i = end + trailing + 2;
        continue;
      }
      out += ch;
      for (i++; i < text.length && text[i] !== ch && text[i] !== "\n"; i++) {
        out += text[i];
        if (ch === '"' && text[i] === "\\" && i + 1 < text.length) out += text[++i];
      }
      if (i < text.length && text[i] === ch) out += ch;
      else i--;
      continue;
    }
    out += ch;
  }
  return out;
}

