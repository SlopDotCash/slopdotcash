// spec/contributor/agentKey.md, "An account holds at most one agent key in use, and creating one revokes the previous"
import { writes as traceWrites } from "./traces/tables.ts";

export const writes = [...traceWrites, "agent_keys"] as const;
