// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { type JournalRecord, type MemberRecord, type ProfileSource, resolveProfileActor as resolved } from "../../gen/frontend__views.ts";

export interface ProfileActorSource {
  readonly id: string;
  readonly login: string;
  readonly avatarUrl?: string;
}

export interface ProfileActor {
  readonly id: string;
  readonly login: string;
  readonly avatarUrl: string;
  readonly url: string;
  readonly kind: "User";
}

export interface ProfileSources {
  readonly login: string;
  readonly actors: ReadonlyArray<ProfileActorSource>;
  readonly people: ReadonlyArray<ProfileActorSource>;
  readonly member: ProfileActorSource | null;
  readonly journal: ReadonlyArray<ProfileActorSource> | null;
}

export interface DatedAward {
  readonly occurredAt: string;
  readonly amount: number;
}

/** @throws {never} */
function asActor(source: ProfileActorSource): ProfileActor {
  const login = source.login.trim();
  const avatarUrl = source.avatarUrl?.trim();
  return {
    id: source.id.trim(),
    login,
    avatarUrl: avatarUrl ? avatarUrl : `https://avatars.githubusercontent.com/${encodeURIComponent(login)}?size=160`,
    url: `https://github.com/${encodeURIComponent(login)}`,
    kind: "User",
  };
}

/** @throws {never} */
export function resolveProfileActor({ login, actors, people, member, journal }: ProfileSources): ProfileActor | undefined {
  const numbers = new Map<string, number>();
  const named = new Map<number, ProfileActorSource>();
  const numbered = (source: ProfileActorSource): ProfileSource => {
    const recordedId = source.id.trim();
    const id = numbers.get(recordedId) ?? numbers.size + 1;
    numbers.set(recordedId, id);
    if (!named.has(id)) named.set(id, source);
    return { id, login: source.login.trim().toLowerCase() };
  };
  const currentActors = actors.map(numbered);
  const directory = people.map(numbered);
  const memberRecord: MemberRecord = member === null ? { tag: "NoMember" } : (() => {
    const found = numbered(member);
    named.set(found.id, member);
    return { tag: "MemberFound", memberId: found.id, memberLogin: found.login };
  })();
  const journalRecord: JournalRecord = journal === null ? { tag: "JournalPending" } : { tag: "JournalLoaded", entries: journal.map(numbered) };
  const id = resolved(login.trim().toLowerCase(), currentActors, directory, memberRecord, journalRecord);
  const source = id > 0 ? named.get(id) : undefined;
  return source === undefined ? undefined : asActor(source);
}
