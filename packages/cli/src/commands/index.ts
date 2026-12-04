import type { RegisteredCommand } from "../runner.ts";
import { deployCommand } from "./deploy.ts";
import { statusCommand } from "./status.ts";
import { testFingerprintCommand } from "./testFingerprint.ts";
import { verifyLiveCommand } from "./verifyLive.ts";

export const commands: readonly RegisteredCommand[] = [statusCommand, deployCommand, verifyLiveCommand, testFingerprintCommand];
