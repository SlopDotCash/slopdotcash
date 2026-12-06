// spec/fees/buybackRpc.md, "Story: Qualify the production buyback from finalized receipts"
import type { Options } from "../../gen/fees__buybackRpc.conformance.ts";
import type { Event, Readiness } from "../../gen/fees__buybackRpc.ts";
import { readinessModel } from "../../src/rpcProbe/probe.vibe";
import { machineDriver } from "../support/machine.ts";

export const driver = await machineDriver<Event, Readiness, string>(() => readinessModel(), { known: ["worker"], otherwise: "other" });

export const options: Options = { keys: ["readiness"], walks: 10, steps: 10 };
