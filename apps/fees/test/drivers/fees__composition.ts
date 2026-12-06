// spec/fees/composition.md, "Story: Every fee receipt names one settled source"
import type { Options } from "../../gen/fees__composition.conformance.ts";
import type { Event, FeeFlow } from "../../gen/fees__composition.ts";
import type { Sender } from "../../gen/fees__runtime.ts";
import { compositionModel } from "../../src/buyback/income.vibe";
import { machineDriver } from "../support/machine.ts";

export const driver = await machineDriver<Event, FeeFlow, Sender>(() => compositionModel(), { known: ["ReleaseWorkflow", "Owner", "Worker", "Other"], otherwise: "Other" });

export const options: Options = { keys: ["composition"], walks: 10, steps: 14 };
