// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause, Exit, Runtime } from "effect";
import { stepRefusal } from "./refusal.ts";

const messageLimit = 400;

const printableFields: Readonly<Record<string, ReadonlyArray<string>>> = {
  ConfigInvalid: ["name", "issue"],
  FeedRefused: ["feed", "reason"],
  ValueFeedUnavailable: ["feed", "reason"],
};

function readField(error: unknown, key: string): unknown {
  try {
    return (typeof error === "object" && error !== null) || typeof error === "function" ? Reflect.get(error, key) : undefined;
  } catch {
    return undefined;
  }
}

function tagOf(error: unknown): string {
  const tag = readField(error, "_tag");
  if (typeof tag === "string") return tag;
  const name = error instanceof Error ? readField(error, "name") : undefined;
  return typeof name === "string" ? name : "Defect";
}

function messageOf(tag: string, error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  const fields = Object.hasOwn(printableFields, tag) ? printableFields[tag] : undefined;
  if (fields !== undefined) {
    return fields
      .flatMap((field) => {
        const value: unknown = readField(error, field);
        return typeof value === "string" ? [`${field}=${value}`] : [];
      })
      .join(", ");
  }
  const message = readField(error, "message");
  return typeof message === "string" ? message : "";
}

/** @throws {never} */
export function failureLine(cause: Cause.Cause<unknown>): string {
  const error = Cause.squash(cause);
  const tag = tagOf(error);
  let refusal: string | undefined;
  try {
    refusal = stepRefusal(error);
  } catch {
    refusal = undefined;
  }
  const capped = (messageOf(tag, error) || (refusal ?? "")).slice(0, messageLimit);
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
