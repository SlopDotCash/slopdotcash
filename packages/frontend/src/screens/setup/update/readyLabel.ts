// spec/frontend/readyLabelForm.md, "The control starts off with the defaults when nothing is saved, saves only bounded settings while on, and keeps the owner's numbers when turned off"; spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths"
import { protectedPathOf, protectedPathProblem, type ReadyLabelConfig, readyLabelLimits, readyLabelOn, readyLabelSetting, readyLabelSettingsOf, type ReadyLabelSettings } from "@repo/backend/client";
import { draftSavable, formDefaults, formStart, savedReadyLabel } from "../../../../gen/frontend__readyLabelForm.ts";

export type ReadyField = "readyLabel" | "readyApprovals" | "readyMaxLines" | "readyMaxFiles" | "readyProtectedPaths";

export type ReadyDraft = Readonly<Record<ReadyField, string>>;

export type ReadyErrors = Readonly<Partial<Record<ReadyField, string>>>;

export const readyFields: ReadonlyArray<ReadyField> = ["readyLabel", "readyApprovals", "readyMaxLines", "readyMaxFiles", "readyProtectedPaths"];

const wholeNumber = /^\d{1,6}$/u;

const recordedText = (value: string) => value.trim();
const recordedWord = (value: string) => value.trim().toLowerCase();

function fieldOf(value: ReadyDraft, field: ReadyField): string {
  for (const [key, entry] of Object.entries(value)) if (recordedText(key) === field) return recordedText(entry);
  return "";
}

/** @throws {never} */
export function countOf(text: string): number {
  const trimmed = text.trim();
  return wholeNumber.test(trimmed) ? Number(trimmed) : 0;
}

/** @throws {never} */
export function pathsOf(text: string): ReadonlyArray<string> {
  return [...new Set(recordedText(text).split("\n").map((line) => line.trim()).filter((line) => line !== ""))];
}

/** @throws {never} */
export function draftOf(value: ReadyDraft): ReadyLabelConfig {
  const paths = pathsOf(fieldOf(value, "readyProtectedPaths")).map(protectedPathOf);
  return {
    enabled: recordedWord(fieldOf(value, "readyLabel")) === "true",
    approvals: countOf(fieldOf(value, "readyApprovals")),
    maxChangedLines: countOf(fieldOf(value, "readyMaxLines")),
    maxChangedFiles: countOf(fieldOf(value, "readyMaxFiles")),
    protectedPaths: paths.filter((path, index) => paths.findIndex((other) => other.pattern === path.pattern) === index),
  };
}

function configOf(settings: ReadyLabelSettings): ReadyLabelConfig {
  return { ...settings, protectedPaths: settings.protectedPaths.map((path) => protectedPathOf(recordedText(path))) };
}

function fieldsOf(config: ReadyLabelConfig): ReadyDraft {
  return {
    readyLabel: String(config.enabled),
    readyApprovals: String(config.approvals),
    readyMaxLines: String(config.maxChangedLines),
    readyMaxFiles: String(config.maxChangedFiles),
    readyProtectedPaths: config.protectedPaths.map((path) => recordedText(path.pattern)).join("\n"),
  };
}

/** @throws {never} */
export function savedReadySettings(manifest: unknown): ReadyLabelSettings | undefined {
  const setting = readyLabelSetting(manifest);
  return setting.tag === "ReadyLabelPresent" ? readyLabelSettingsOf(setting) : undefined;
}

/** @throws {never} */
export function initialReadyDraft(saved: ReadyLabelSettings | undefined): ReadyDraft {
  return fieldsOf(formStart(saved !== undefined, saved ? configOf(saved) : formDefaults));
}

/** @throws {never} */
export function nextReadyLabel(value: ReadyDraft, saved: ReadyLabelSettings | undefined): ReadyLabelSettings | undefined {
  const draft = draftOf(value);
  if (!draftSavable(draft)) return saved;
  const setting = savedReadyLabel(saved !== undefined, saved ? configOf(saved) : formDefaults, draft);
  return setting.tag === "ReadyLabelPresent" ? readyLabelSettingsOf(setting) : undefined;
}

function rangeError(count: number, minimum: number, maximum: number): string | undefined {
  return count >= minimum && count <= maximum ? undefined : `Enter a whole number from ${minimum} to ${maximum}.`;
}

function pathsProblem(paths: ReadonlyArray<string>): string | undefined {
  if (paths.length > readyLabelLimits.maxProtectedPaths) return `List at most ${readyLabelLimits.maxProtectedPaths} paths.`;
  return paths.flatMap((path) => {
    const problem = protectedPathProblem(path);
    return problem === null ? [] : [`${recordedText(path)}: ${problem}`];
  })[0];
}

/** @throws {never} */
export function readyErrors(value: ReadyDraft): ReadyErrors {
  const draft = draftOf(value);
  if (draftSavable(draft)) return {};
  const limits = readyLabelLimits;
  const found: ReadonlyArray<readonly [ReadyField, string | undefined]> = [
    ["readyApprovals", rangeError(draft.approvals, limits.minApprovals, limits.maxApprovals)],
    ["readyMaxLines", rangeError(draft.maxChangedLines, limits.minChangedLines, limits.maxChangedLines)],
    ["readyMaxFiles", rangeError(draft.maxChangedFiles, limits.minChangedFiles, limits.maxChangedFiles)],
    ["readyProtectedPaths", pathsProblem(draft.protectedPaths.map((path) => path.pattern))],
  ];
  return Object.fromEntries(found.filter((entry): entry is readonly [ReadyField, string] => entry[1] !== undefined));
}

/** @throws {never} */
export function readySummary(manifest: unknown): string {
  const settings = readyLabelOn(manifest);
  if (settings === null) return "Off";
  const extra = settings.protectedPaths.length;
  const approvals = `${settings.approvals} approval${settings.approvals === 1 ? "" : "s"}`;
  return `On: ${approvals}, at most ${settings.maxChangedLines} lines in ${settings.maxChangedFiles} files${extra ? `, ${extra} extra protected path${extra === 1 ? "" : "s"}` : ""}`;
}
