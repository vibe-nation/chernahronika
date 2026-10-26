import { MagnitskyEvent } from '../models';
import { PARLIAMENT_GROUP_NAME } from './elections';
import { textMatchesQuery } from './name-query';
import { RoleGroup } from './role-order';

/** One searchable name: an office-holder of the roles grid, a victim of the
    events, or both — Луканов, Гешев — merged on the exact name. */
export interface PersonRosterEntry {
  name: string;
  /** „Къро“ — as the events' `victims` spell it; absent for most office-holders.
      The one person's events should agree on it, but if they do not, every
      spelling is kept, joined with a comma. */
  nickname?: string;
  /** How many tenures the chart holds for them. */
  tenures: number;
  /** The events that carry them under `victims`, oldest first. */
  events: readonly MagnitskyEvent[];
}

/** Which half of the roster a search reads: the people of the roles grid
    (bars), the institutions panel's search, or the people of the events
    (lines), the header's. */
export type SearchScope = 'roles' | 'victims';

/* An entry belongs to the roles scope by holding a bar, to the victims scope
   by being carried by an event; the eight who do both belong to both. */
function inSearchScope(entry: PersonRosterEntry, scope: SearchScope): boolean {
  return scope === 'roles' ? entry.tenures > 0 : entry.events.length > 0;
}

/* The searchable roster: office-holders keyed by `items[].name`, and the
   victims keyed by `events[].victims[]`, one entry per name. Deduplicated
   because roles.json repeats a person once per tenure — that repetition is
   exactly what `tenures` reports — and sorted so the list reads the same way
   twice. `Народно събрание` is skipped: its items are assemblies (`48-о НС`),
   not people, and a search that offers to light one is offering a row the
   filter cannot mean. */
export function collectPersonRoster(roles: readonly RoleGroup[], events: readonly MagnitskyEvent[]): readonly PersonRosterEntry[] {
  const entries = new Map<string, { tenures: number; events: MagnitskyEvent[]; nicknames: Set<string> }>();
  const entryOf = (name: string) => {
    let entry = entries.get(name);
    if (!entry) entries.set(name, (entry = { tenures: 0, events: [], nicknames: new Set() }));
    return entry;
  };
  for (const group of roles) {
    if (group.name === PARLIAMENT_GROUP_NAME) continue;
    /* RoleGroup carries `items` through its index signature, so it arrives as
       `unknown` — narrow rather than cast. */
    const items = group['items'];
    if (!Array.isArray(items)) continue;
    for (const item of items as { name?: string }[]) {
      if (item?.name) entryOf(item.name).tenures++;
    }
  }
  const dated = [...events].sort((a, b) => a.date.localeCompare(b.date));
  for (const event of dated) {
    for (const { name, nickname } of event.victims ?? []) {
      const entry = entryOf(name);
      entry.events.push(event);
      if (nickname) entry.nicknames.add(nickname);
    }
  }
  return Array.from(entries, ([name, { tenures, events, nicknames }]) => ({
    name,
    nickname: nicknames.size ? [...nicknames].join(', ') : undefined,
    tenures,
    events,
  })).sort((a, b) => a.name.localeCompare(b.name, 'bg'));
}

/* A name answers a query by its own text and nickname read as one — „Митьо
   Очите“ reaches Димитър Желязков, „Красимир Къро“ the man of that name and
   nickname — or by any of its events' titles, which is how „Пчела“ reaches the
   restaurant's owner, whom nothing else names. Word by word, in any order
   (`textMatchesQuery`). */
function rosterEntryMatches(entry: PersonRosterEntry, query: string): boolean {
  const named = entry.nickname ? `${entry.name} ${entry.nickname}` : entry.name;
  return textMatchesQuery(named, query) || entry.events.some((event) => textMatchesQuery(event.title, query));
}

/**
 * The entries of one scope that answer `query`. Prefix matches lead: typing
 * "Бор" should reach Борисов before everyone whose middle name contains it.
 *
 * @param query Already trimmed and lowercased with the Bulgarian locale, as
 *   `personQueryNorm` holds it; an empty query lists the whole scope, in the
 *   roster's own name order, so the field doubles as a way to see who is in
 *   the chart at all.
 */
export function searchRoster(roster: readonly PersonRosterEntry[], scope: SearchScope, query: string): PersonRosterEntry[] {
  const scoped = roster.filter((entry) => inSearchScope(entry, scope));
  if (!query) return scoped;
  const rank = (entry: PersonRosterEntry) => (entry.name.toLocaleLowerCase('bg').startsWith(query) ? 0 : 1);
  return scoped.filter((entry) => rosterEntryMatches(entry, query)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'bg'));
}
