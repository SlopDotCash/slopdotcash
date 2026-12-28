// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause, Exit, Runtime } from "effect";
import { stepRefusal } from "./refusal.ts";

const messageLimit = 400;

const printableFields: Readonly<Record<string, ReadonlyArray<string>>> = {
  ConfigInvalid: ["name", "issue"],
  FeedRefused: ["feed", "reason"],
  ValueFeedUnavailable: ["feed", "reason"],
};

function oneLine(text: string): string {
  return text.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ");
}

function tagOf(error: unknown): string {
  const tag =
    typeof error === "object" && error !== null && "_tag" in error && typeof error._tag === "string"
      ? error._tag
      : error instanceof Error
        ? error.name
        : "Defect";
  return oneLine(tag).trim() || "Defect";
}

function messageOf(tag: string, error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  const fields = Object.hasOwn(printableFields, tag) ? printableFields[tag] : undefined;
  if (fields !== undefined) {
    return fields
      .flatMap((field) => {
        const value: unknown = Reflect.get(error, field);
        return typeof value === "string" ? [`${field}=${value}`] : [];
      })
      .join(", ");
  }
  return "message" in error && typeof error.message === "string" ? error.message : "";
}

/** @throws {never} */
export function failureLine(cause: Cause.Cause<unknown>): string {
  const error = Cause.squash(cause);
  const tag = tagOf(error);
  const capped = oneLine(messageOf(tag, error) || (stepRefusal(error) ?? "")).trim().slice(0, messageLimit);
  const last = capped.charCodeAt(capped.length - 1);
  const message = last >= 0xd800 && last <= 0xdbff ? capped.slice(0, -1) : capped;
  return message === "" ? tag : `${tag}: ${message}`;
}

/** @throws {never} */
export function exitWithCode<A, E>(exit: Exit.Exit<A, E>, onExit: (code: number) => void): void {
  const exited = (code: number) => {
    onExit(code);
    process.exitCode = code;
    process.stdout.write("", () => process.stderr.write("", () => process.exit(code)));
  };
  if (Exit.isSuccess(exit) && typeof exit.value === "number") exited(exit.value);
  else Runtime.defaultTeardown(exit, exited);
}
