// spec/fees/diagnostics.md, "Story: Inspect the exact active fee Worker without changing anything"
import type { Options } from "../../gen/fees__diagnostics.conformance.ts";
import type { Diagnostic, Event } from "../../gen/fees__diagnostics.ts";
import { diagnosticModel } from "../../src/programs/inspectFeeWorker.vibe";
import { senderlessMachineDriver } from "../support/machine.ts";

export const driver = await senderlessMachineDriver<Event, Diagnostic>(() => diagnosticModel());

export const options: Options = { keys: ["diagnostic"], walks: 10, steps: 12 };
