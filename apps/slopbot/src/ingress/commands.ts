// spec/slopbot/cardGate.md, "Waive and trust work only for someone with write access"; spec/slopbot/appeals.md, "Only the author opens an appeal of a recorded finding, once per revision"; spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { visibleMarkdown } from "../review/evidence.ts";

const waiveCommand = /(?:^|\r?\n) {0,3}\/slopbot\s+waive(?=\s|$)/u;
const trustCommand = /(?:^|\r?\n) {0,3}\/slopbot\s+trust\s+@([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?=\s|$)/u;
const disputeCommand = /(?:^|\r?\n) {0,3}\/slopbot\s+dispute(?::|\s|$)/u;
const appealCommand = /(?:^|\r?\n) {0,3}\/slopbot\s+appeal(?::|\s|$)/u;
const decisionCommand = /(?:^|\r?\n) {0,3}\/slopbot\s+(accept|reject|uphold|deny)(?=\s|$)/u;
const appealPrefix = /(?:^|\r?\n) {0,3}\/slopbot\s+(?:appeal|dispute)(?::|\b)\s*/u;

export interface DecisionCommand {
  readonly command: string;
  readonly target: string;
}

/** @throws {never} */
export function waiveCommandIn(body: string): boolean {
  return waiveCommand.test(visibleMarkdown(body));
}

/** @throws {never} */
export function trustLoginIn(body: string): string | undefined {
  return trustCommand.exec(visibleMarkdown(body))?.[1];
}

/** @throws {never} */
export function disputeCommandIn(body: string): boolean {
  return disputeCommand.test(visibleMarkdown(body));
}

/** @throws {never} */
export function appealCommandIn(body: string): boolean {
  return appealCommand.test(visibleMarkdown(body));
}

/** @throws {never} */
export function decisionCommandIn(body: string): DecisionCommand | undefined {
  const text = visibleMarkdown(body);
  const match = decisionCommand.exec(text);
  if (match?.[1] === undefined) return undefined;
  const target = text.slice(match.index + match[0].length).trim().split(/\s+/u)[0] ?? "";
  return { command: match[1], target };
}

/** @throws {never} */
export function appealStatementIn(body: string, limit: number): string | undefined {
  const text = visibleMarkdown(body);
  if (!appealCommand.test(text) && !disputeCommand.test(text)) return undefined;
  return text.replace(appealPrefix, "\n").trim().slice(0, limit) || "(no reason given)";
}
