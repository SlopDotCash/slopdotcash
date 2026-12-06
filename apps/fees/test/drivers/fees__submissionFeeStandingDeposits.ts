// spec/fees/submissionFeeStandingDeposits.md, "Story: Take and settle standing deposits only as burned SLOP on the standing ledger"
import type { Options } from "../../gen/fees__submissionFeeStandingDeposits.conformance.ts";
import type { Event, StandingState } from "../../gen/fees__submissionFeeStandingDeposits.ts";
import { standingDepositModel } from "../../src/submissionFee/standing.vibe";
import { senderlessMachineDriver } from "../support/machine.ts";

export const driver = await senderlessMachineDriver<Event, StandingState>(() => standingDepositModel());

export const options: Options = { keys: ["standing"], walks: 10, steps: 16 };
