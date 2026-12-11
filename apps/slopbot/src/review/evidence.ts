// spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { type ChangeType, type EvidenceField, commonEvidence, evidenceFindingForScope, requiredEvidence, validChangeTypes } from "../../gen/slopbot__closure.ts";

export const participationFooter = "Made via @slopdotcash";
export const evidenceHeading = "## Evidence";

export interface PolicyText {
  readonly path: string;
  readonly text: string;
  readonly truncated: boolean;
}

export interface MissingEvidence {
  readonly source: string;
  readonly quote: string;
  readonly fields: string[];
}

const changeTypesLabel = "Change types";

const fieldLabels: Readonly<Record<EvidenceField, string>> = {
  TestResults: "Test results",
  ProofOfChange: "Proof of change",
  RuntimeLogs: "Runtime logs",
  UiVideo: "UI video",
  UiScreenshots: "UI screenshots",
  Benchmarks: "Benchmarks",
  OnDeviceTesting: "On-device testing",
};

const allFields = Object.keys(fieldLabels) as EvidenceField[];

const changeTypes: ReadonlyMap<string, ChangeType> = new Map([
  ["docs", "Docs"],
  ["non-ui", "NonUi"],
  ["ui", "Ui"],
  ["performance", "Performance"],
  ["hardware", "Hardware"],
]);

const guideLabels = [changeTypesLabel, ...allFields.filter((field) => field !== "UiScreenshots").map((field) => fieldLabels[field])].map((label) => `${label}:`);

interface ScanState {
  readonly inComment: boolean;
  readonly codeRun: number;
}

function tickRun(text: string, start: number): number {
  let run = 0;
  while (text[start + run] === "`") run += 1;
  return run;
}

function closingTickEnd(text: string, from: number, run: number): number {
  let cursor = from;
  while (cursor < text.length) {
    if (text[cursor] !== "`") {
      cursor += 1;
      continue;
    }
    const closing = tickRun(text, cursor);
    if (closing === run) return cursor + closing;
    cursor += closing;
  }
  return -1;
}

const paragraphBreak = /^(?:[ \t]*$| {0,3}(?:#{1,6}(?:[ \t]|$)|[-*+](?:[ \t]|$)|\d{1,9}[.)](?:[ \t]|$)|`{3,}|~{3,}|>|<!--|([-*_])(?:[ \t]*\1){2,}[ \t]*$))/u;

function paragraphEnds(lines: readonly string[]): number[] {
  const ends: number[] = new Array<number>(lines.length);
  let end = lines.length;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    ends[index] = end;
    if (paragraphBreak.test(lines[index] ?? "")) end = index;
  }
  return ends;
}

function stripHtmlComments(line: string, state: ScanState, lines: readonly string[], index: number, paragraphEnd: number): { readonly text: string; readonly state: ScanState } {
  let cursor = 0;
  let open = state.inComment;
  let codeRun = state.codeRun;
  let visible = "";
  while (cursor < line.length) {
    if (open) {
      const close = line.indexOf("-->", cursor);
      if (close === -1) return { text: visible, state: { inComment: true, codeRun: 0 } };
      cursor = close + 3;
      open = false;
      continue;
    }
    if (codeRun > 0) {
      const end = closingTickEnd(line, cursor, codeRun);
      if (end === -1) return { text: visible, state: { inComment: false, codeRun } };
      cursor = end;
      codeRun = 0;
      continue;
    }
    const start = line.indexOf("<!--", cursor);
    const tick = line.indexOf("`", cursor);
    if (tick !== -1 && (start === -1 || tick < start)) {
      const run = tickRun(line, tick);
      const end = closingTickEnd(line, tick + run, run);
      if (end !== -1) {
        visible += line.slice(cursor, end);
        cursor = end;
        continue;
      }
      let closesLater = false;
      for (let later = index + 1; later < paragraphEnd && !closesLater; later += 1) closesLater = closingTickEnd(lines[later] ?? "", 0, run) !== -1;
      if (closesLater) {
        return { text: visible + line.slice(cursor), state: { inComment: false, codeRun: run } };
      }
      visible += line.slice(cursor, tick + run);
      cursor = tick + run;
      continue;
    }
    if (start === -1) return { text: visible + line.slice(cursor), state: { inComment: false, codeRun: 0 } };
    visible += line.slice(cursor, start);
    cursor = start + 4;
    open = true;
  }
  return { text: visible, state: { inComment: open, codeRun } };
}

function visibleLines(markdown: string): string[] {
  let fence: string | undefined;
  let state: ScanState = { inComment: false, codeRun: 0 };
  const rawLines = markdown.split(/\r?\n/u);
  const ends = paragraphEnds(rawLines);
  return rawLines.map((rawLine, index) => {
    const line = rawLine.trimEnd();
    if (fence !== undefined) {
      const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
      const closing = delimiter?.[1];
      if (closing?.startsWith(fence) && delimiter?.[2]?.trim() === "") fence = undefined;
      return "";
    }
    if (!state.inComment && state.codeRun === 0) {
      const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
      if (delimiter?.[1]) {
        fence = delimiter[1];
        return "";
      }
    }
    const stripped = stripHtmlComments(line, state, rawLines, index, ends[index] ?? rawLines.length);
    state = stripped.state;
    return stripped.text.trimEnd();
  });
}

function evidenceSection(lines: string[]): string[] {
  const start = lines.indexOf(evidenceHeading);
  if (start === -1) return [];
  const end = lines.findIndex((line, index) => index > start && (/^#{1,2}\s/u.test(line) || line === participationFooter));
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

function evidenceValue(section: string[], label: string): string | undefined {
  const prefix = `${label}:`;
  const values = section
    .map((line) => line.trimEnd().replace(/^ {0,3}(?:[-*+] )?/u, ""))
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(prefix.length).trim());
  return values.length === 1 ? values[0] : undefined;
}

const placeholderHosts = /^(?:(?:[\w-]+\.)*example\.(?:com|net|org)|(?:[\w-]+\.)*(?:example|invalid|localhost)|localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|(?:www\.)?(?:placeholder|dummy|fake)\.[a-z]+|foo\.bar|test\.com)$/iu;
const placeholderPaths = /^\/(?:todo|tbd|placeholder|none|n\/?a|example|foo|bar|\.{2,})\/?$/iu;
const placeholderPhrases = /^(?:will\s+(?:add|provide|update|upload)|coming\s+soon\b|to\s+be\s+(?:added|determined|provided|done)\b|see\s+(?:above|below|pr|description|diff)\b|placeholder\b|no\s+(?:changes?|evidence|logs?|tests?)\s+(?:needed|required|applicable)\b)/iu;

function publicIpv6(host: string): boolean {
  const address = host.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/u.exec(address);
  if (mapped !== null) {
    const high = Number.parseInt(mapped[1] ?? "", 16);
    const low = Number.parseInt(mapped[2] ?? "", 16);
    const [a, b, c] = [high >> 8, high & 255, low >> 8];
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 2) || (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
  }
  const first = Number.parseInt(address.split(":")[0] || "0", 16);
  return address !== "::" && address !== "::1" && !(first >= 0xfe80 && first <= 0xfebf) &&
    !(first >= 0xfc00 && first <= 0xfdff) && first < 0xff00 && !address.startsWith("2001:db8:");
}

function checkableLink(reference: string): boolean {
  const url = URL.parse(reference);
  const host = url?.hostname.replace(/\.+$/u, "") ?? "";
  const dotted = host.startsWith("[") ? publicIpv6(host) : host.includes(".");
  return url !== null && url.pathname.length > 1 && url.username === "" && url.password === "" && dotted &&
    !placeholderHosts.test(host) && !placeholderPaths.test(url.pathname);
}

function substantiveInlineText(value: string): boolean {
  if (placeholderPhrases.test(value)) return false;
  const words = value.match(/[\p{L}\p{N}][\p{L}\p{N}_./-]*/gu) ?? [];
  if (words.length < 5) return false;
  return new Set(words.map((word) => word.toLowerCase())).size >= 4;
}

function hasEvidence(field: EvidenceField, value: string | undefined): boolean {
  if (!value) return false;
  const linked = (value.match(/https:\/\/(?:\[[0-9a-f:]+\][^\s<>()[\]]*|[^\s<>()[\]]+)/giu) ?? []).some(checkableLink);
  if (/^(?:n\/?a\b|not applicable\b|none\b|tbd\b|todo\b|pending\b)/iu.test(value)) return false;
  if (/^not (?:run|tested)\b/iu.test(value)) return linked;
  if (field === "UiVideo" || field === "UiScreenshots") return linked;
  return linked || substantiveInlineText(value);
}

function publishedGuide(policy: readonly PolicyText[]): PolicyText | undefined {
  return policy.find(({ path, text, truncated }) =>
    !truncated && /(?:^|\/)contributing\.md$/iu.test(path) && visibleLines(text).includes(evidenceHeading) && guideLabels.every((label) => text.includes(label)));
}

function guideListsScreenshots(guide: PolicyText): boolean {
  return evidenceSection(visibleLines(guide.text)).some((line) => /^ {0,3}(?:[-*+] )?(?:`UI screenshots:`|UI screenshots:)(?:\s|$)/u.test(line));
}

function ordered(fields: EvidenceField[]): EvidenceField[] {
  return fields.filter((field, index) => fields.indexOf(field) === index);
}

export function hasSlopParticipationFooter(body: string): boolean {
  return visibleLines(body).includes(participationFooter);
}

/** @throws {never} */
export function missingSubmissionEvidenceForScope(body: string, policy: readonly PolicyText[], closeAll: boolean): MissingEvidence | null {
  const guide = publishedGuide(policy);
  if (guide === undefined) return null;
  const lines = visibleLines(body);
  const footer = lines.includes(participationFooter);
  const section = evidenceSection(lines);
  const declared = evidenceValue(section, changeTypesLabel)?.replace(/\.$/u, "").split(",").map((type) => type.trim()) ?? [];
  const types = declared.flatMap((type) => {
    const known = changeTypes.get(type);
    return known === undefined ? [] : [known];
  });
  const typesMalformed = declared.length === 0 || types.length !== declared.length;
  const screenshots = types.includes("Ui") && guideListsScreenshots(guide);
  const supplied = allFields.filter((field) => hasEvidence(field, evidenceValue(section, fieldLabels[field])));
  if (!evidenceFindingForScope(true, footer, closeAll, typesMalformed, types, supplied, screenshots)) return null;
  const required = requiredEvidence(types, screenshots);
  const fields = ordered([...commonEvidence, ...types.flatMap((type) => requiredEvidence([type], false)), ...required])
    .filter((field) => required.includes(field) && !supplied.includes(field))
    .map((field) => fieldLabels[field]);
  return { source: guide.path, quote: evidenceHeading, fields: validChangeTypes(types, typesMalformed) ? fields : [changeTypesLabel, ...fields] };
}

/** @throws {never} */
export function missingSubmissionEvidence(body: string, policy: readonly PolicyText[]): MissingEvidence | null {
  return missingSubmissionEvidenceForScope(body, policy, false);
}
