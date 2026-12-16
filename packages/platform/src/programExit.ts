// spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Cause, Exit, Runtime } from "effect";
import { stepRefusal } from "./refusal.ts";

const messageLimit = 400;

const printableFields: Readonly<Record<string, ReadonlyArray<string>>> = {
  ConfigInvalid: ["name", "issue"],
  FeedRefused: ["feed", "reason"],
  ValueFeedUnavailable: ["feed", "reason"],
};

function fieldOf(error: unknown, key: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  try {
    return Reflect.get(error, key);
  } catch {
    return undefined;
  }
}

function tagOf(error: unknown): string {
  const tag: unknown = fieldOf(error, "_tag");
  if (typeof tag === "string") return tag;
  try {
    if (error instanceof Error) {
      const name: unknown = fieldOf(error, "name");
      return typeof name === "string" ? name : "Defect";
    }
  } catch {
    return "Defect";
  }
  return "Defect";
}

function messageOf(tag: string, error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  const fields = Object.hasOwn(printableFields, tag) ? printableFields[tag] : undefined;
  if (fields !== undefined) {
    return fields
      .flatMap((field) => {
        const value: unknown = fieldOf(error, field);
        return typeof value === "string" ? [`${field}=${value}`] : [];
      })
      .join(", ");
  }
  const message: unknown = fieldOf(error, "message");
  return typeof message === "string" ? message : "";
}

/** @throws {never} */
export function failureLine(cause: Cause.Cause<unknown>): string {
  const error = Cause.squash(cause);
  const tag = tagOf(error);
  const capped = (messageOf(tag, error) || (stepRefusal(error) ?? "")).slice(0, messageLimit);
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
