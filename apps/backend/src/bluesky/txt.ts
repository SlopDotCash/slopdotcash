// spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in"

function escapedAt(text: string, at: number): { readonly value: string; readonly next: number } | undefined {
  const digits = text.slice(at + 1, at + 4);
  if (/^[0-9]{3}$/u.test(digits)) {
    const code = Number(digits);
    return code <= 255 ? { value: String.fromCharCode(code), next: at + 4 } : undefined;
  }
  const next = text.charAt(at + 1);
  return next === "" ? undefined : { value: next, next: at + 2 };
}

/** @throws {never} */
export function txtRecordValue(data: string): string | undefined {
  const text = data.trim();
  if (text === "") return undefined;
  if (!text.startsWith('"')) {
    let value = "";
    for (let at = 0; at < text.length; at += 1) {
      const char = text.charAt(at);
      if (char === '"' || char === " " || char === "\t") return undefined;
      if (char !== "\\") {
        value += char;
        continue;
      }
      const escaped = escapedAt(text, at);
      if (escaped === undefined) return undefined;
      value += escaped.value;
      at = escaped.next - 1;
    }
    return value;
  }
  let value = "";
  let at = 0;
  while (at < text.length) {
    while (text[at] === " " || text[at] === "\t") at += 1;
    if (at >= text.length) break;
    if (text[at] !== '"') return undefined;
    at += 1;
    let closed = false;
    while (at < text.length) {
      const char = text.charAt(at);
      if (char === '"') {
        closed = true;
        at += 1;
        break;
      }
      if (char !== "\\") {
        value += char;
        at += 1;
        continue;
      }
      const escaped = escapedAt(text, at);
      if (escaped === undefined) return undefined;
      value += escaped.value;
      at = escaped.next;
    }
    if (!closed) return undefined;
  }
  return value;
}

/** @throws {never} */
export function singleDidFromTxt(records: readonly string[]): string | undefined {
  const dids = new Set<string>();
  for (const record of records) {
    const value = txtRecordValue(record);
    if (value?.startsWith("did=")) dids.add(value.slice("did=".length));
  }
  const [only] = dids;
  return dids.size === 1 ? only : undefined;
}
