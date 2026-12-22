// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"; spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/points/profiles.md, "A missing issue history is recorded as a coverage gap, never as zero"
import type { Person } from "@repo/backend/client";
import { type ProfileIndex, profileCounts } from "@repo/points/client";
import type { RegistryProject } from "../../reads/registry.vibe";

export interface ListedPerson {
  readonly id: string;
  readonly login: string;
  readonly merged: number | null;
  readonly member?: Person;
}

export const peoplePageSize = 24;

/** @throws {never} */
function objectOf(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Readonly<Record<string, unknown>>) : undefined;
}

/** @throws {never} */
export function stewardsOf(projects: ReadonlyArray<RegistryProject>): ReadonlyMap<string, ReadonlyArray<string>> {
  const stewards = new Map<string, string[]>();
  for (const project of projects) {
    const state = objectOf(project.authority)?.state;
    const verified = typeof state === "string" && state.trim().toLowerCase() === "verified";
    const nodeId = objectOf(objectOf(objectOf(project.steward)?.github))?.nodeId;
    if (!verified || typeof nodeId !== "string" || typeof project.name !== "string") continue;
    const recordedId = nodeId.trim();
    const name = project.name.trim();
    if (recordedId === "" || name === "") continue;
    stewards.set(recordedId, [...(stewards.get(recordedId) ?? []), name]);
  }
  return stewards;
}

/** @throws {never} */
export function listedPeople(census: ProfileIndex | undefined, members: ReadonlyArray<Person> | undefined): ReadonlyArray<ListedPerson> {
  const byId = new Map<string, ListedPerson>();
  for (const person of census?.people ?? []) {
    const id = person.id.trim();
    byId.set(id, { id, login: person.login.trim(), merged: profileCounts(person).merged });
  }
  for (const member of members ?? []) {
    const id = member.actor.id.trim();
    const known = byId.get(id);
    byId.set(id, { id, login: known?.login ?? member.actor.login.trim(), merged: known?.merged ?? null, member });
  }
  return [...byId.values()].sort((left, right) => left.login.localeCompare(right.login));
}

