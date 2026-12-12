// spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import { poolStartable } from "../../gen/settlement__prizePots.ts";

export interface ProjectEvent {
  readonly start: number;
  readonly deadline: number;
}

/** @throws {never} */
export function eventPoolStartable(now: number, event: ProjectEvent): boolean {
  return poolStartable(now, event.start, event.deadline);
}
