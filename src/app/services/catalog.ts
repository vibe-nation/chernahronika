import { EventCategory, EventStyleName, MagnitskyEvent, PersonEntry } from '../models';
import { eventCategoryTag } from './event-categories';
import { PersonPhoto, personByExactName, toPersonRoster } from './person-photo';
import { PersonPill, eventPills } from './person-pill';
import { nicknameRoster, nicknamesOf } from './event-lines';
import { RoleGroup } from './role-order';
import { eventSlug, personSlug } from './slugs';
import { SourceRow, toSourceRow } from './source-row';
import { latinSlug } from './translit';
import { withNamesakesApart } from './namesakes';

/* The event and person pages read the same three files as the timeline —
   `events.json`, `persons.json`, `roles.json` — through this module, which
   turns them into what each page prints. Pure, so the build (reading the files
   from disk) and the browser (fetching them) get the same pages. */

/** The raw files, as `public/data/` holds them. */
export interface RawData {
  events: readonly MagnitskyEvent[];
  persons: readonly PersonEntry[];
  roles: readonly RoleGroup[];
}

/** An event in a list: enough to name it and link to it. */
export interface EventSummary {
  slug: string;
  title: string;
  date: string;
  subtitle?: string;
  category?: EventCategory;
  /** „Убийство“, „Опит за убийство“…; null for an event of no group (an interview, a resignation). */
  categoryTag: string | null;
  /** The preset its line on the chart is drawn with, when the data names one. */
  style?: EventStyleName;
  /** The nicknames of the people it names, which its title may carry („– Нотариуса“). */
  nicknames?: string[];
}

/** A person in a list. */
export interface PersonSummary {
  slug: string;
  name: string;
  nickname?: string;
  photo?: string;
  /** The offices they held, latest first, each once. */
  offices: string[];
  /** How many events of the chronicle happened to them. */
  victimOf: number;
}

/** A pill on a page, with the person's own page when they have one. */
export interface LinkedPill {
  pill: PersonPill;
  slug?: string;
}

export interface EventPageData extends EventSummary {
  description?: string;
  comment?: string;
  sources: SourceRow[];
  /** Whom it happened to. */
  victims: LinkedPill[];
  /** The office-holders it is tagged with. */
  persons: LinkedPill[];
  previous: EventSummary | null;
  next: EventSummary | null;
  /** The query that opens the event on the timeline (`/`). */
  timeline: Record<string, string>;
}

/** One tenure on a person page. */
export interface Tenure {
  office: string;
  from: string;
  /** Null while it lasts. */
  to: string | null;
}

export interface PersonPageData extends PersonSummary {
  fullName?: string;
  photoSource?: string;
  /** Oldest first. */
  tenures: Tenure[];
  /** The events that happened to them, oldest first. */
  events: EventSummary[];
  /** The events they are named in as an office-holder, oldest first. */
  mentions: EventSummary[];
  /** The query that lights them on the timeline (`/`). */
  timeline: Record<string, string>;
}

export interface Catalog {
  events: readonly EventPageData[];
  persons: readonly PersonPageData[];
  eventBySlug: ReadonlyMap<string, EventPageData>;
  personBySlug: ReadonlyMap<string, PersonPageData>;
}

/* How the timeline's query reads them — see `readUrlSelection` and
   `PERSONS_PARAM` in `index.component.ts`. */
function eventTimelineQuery(event: MagnitskyEvent): Record<string, string> {
  return { type: 'event', date: event.date, name: latinSlug(event.title) };
}

function personTimelineQuery(name: string): Record<string, string> {
  return { persons: latinSlug(name) };
}

function summaryOf(event: MagnitskyEvent, roster: ReadonlyMap<string, string>): EventSummary {
  const nicknames = Object.values(nicknamesOf(event, roster) ?? {});
  return {
    slug: eventSlug(event),
    title: event.title,
    date: event.date,
    ...(event.subtitle ? { subtitle: event.subtitle } : {}),
    ...(event.category ? { category: event.category } : {}),
    categoryTag: eventCategoryTag(event.category),
    ...(event.style ? { style: event.style } : {}),
    ...(nicknames.length ? { nicknames } : {}),
  };
}

/* `PARLIAMENT_GROUP_NAME` of `elections.ts`, spelt out: that module brings the
   chart's code along, which the pages do not need. */
const PARLIAMENT_GROUP_NAME = 'Народно събрание';

interface RoleItem {
  name?: string;
  value?: [string, string | null];
}

/* The office-holders' tenures by name. `Народно събрание` is left out: its
   rows are assemblies (`48-о НС`), not people. */
function tenuresByName(roles: readonly RoleGroup[]): Map<string, Tenure[]> {
  const byName = new Map<string, Tenure[]>();
  for (const group of roles) {
    if (group.name === PARLIAMENT_GROUP_NAME) continue;
    const items = group['items'];
    if (!Array.isArray(items)) continue;
    for (const item of items as RoleItem[]) {
      if (!item?.name || !item.value?.[0]) continue;
      const list = byName.get(item.name) ?? [];
      list.push({ office: group.name, from: item.value[0], to: item.value[1] ?? null });
      byName.set(item.name, list);
    }
  }
  for (const list of byName.values()) list.sort((a, b) => a.from.localeCompare(b.from));
  return byName;
}

function uniqueBySlug<T extends { slug: string }>(items: readonly T[], what: string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    /* Two entries on one address would leave one of them without a page:
       fail the build rather than publish that. */
    if (map.has(item.slug)) throw new Error(`Two ${what} share the address "${item.slug}"`);
    map.set(item.slug, item);
  }
  return map;
}

export function buildCatalog(data: RawData): Catalog {
  const people: PersonPhoto[] = toPersonRoster([], [...data.persons]);
  const entries = new Map(data.persons.map((entry) => [entry.name, entry]));
  const tenures = tenuresByName(data.roles);
  const events = withNamesakesApart(data.events).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'bg'));
  const roster = nicknameRoster(events);
  const summaries = events.map((event) => summaryOf(event, roster));

  /* Everyone with a page: the office-holders and the victims. */
  const names = new Set<string>([...tenures.keys()]);
  for (const event of events) for (const victim of event.victims ?? []) names.add(victim.name);
  const slugOf = (name: string) => (names.has(name) ? personSlug(name) : undefined);

  const linked = (pills: PersonPill[]): LinkedPill[] => pills.map((pill) => ({ pill, slug: slugOf(pill.name) }));

  const eventPages: EventPageData[] = events.map((event, i) => {
    const victimNames = (event.victims ?? []).map((victim) => victim.name);
    const nicknames = nicknamesOf(event, roster);
    const pills = eventPills(victimNames, event.persons ?? [], people, event.date, nicknames);
    const victimCount = new Set(victimNames).size;
    return {
      ...summaries[i],
      ...(event.description ? { description: event.description } : {}),
      ...(event.comment ? { comment: event.comment } : {}),
      sources: (event.sources ?? []).map(toSourceRow),
      victims: linked(pills.slice(0, victimCount)),
      persons: linked(pills.slice(victimCount)),
      previous: summaries[i - 1] ?? null,
      next: summaries[i + 1] ?? null,
      timeline: eventTimelineQuery(event),
    };
  });

  const personPages: PersonPageData[] = [...names]
    .sort((a, b) => a.localeCompare(b, 'bg'))
    .map((name) => {
      const own = tenures.get(name) ?? [];
      const victimOf = events.flatMap((event, i) => ((event.victims ?? []).some((victim) => victim.name === name) ? [summaries[i]] : []));
      const mentions = events.flatMap((event, i) => ((event.persons ?? []).includes(name) ? [summaries[i]] : []));
      const nicknames = new Set(
        events.flatMap((event) => (event.victims ?? []).filter((victim) => victim.name === name && victim.nickname).map((victim) => victim.nickname!))
      );
      const entry = entries.get(name);
      const photo = personByExactName(name, people)?.photo;
      return {
        slug: personSlug(name),
        name,
        ...(nicknames.size ? { nickname: [...nicknames].join(', ') } : {}),
        ...(photo ? { photo } : {}),
        ...(entry?.fullName && entry.fullName !== name ? { fullName: entry.fullName } : {}),
        ...(photo && entry?.photoSource ? { photoSource: entry.photoSource } : {}),
        offices: [...new Set([...own].reverse().map((tenure) => tenure.office))],
        victimOf: victimOf.length,
        tenures: own,
        events: victimOf,
        mentions,
        timeline: personTimelineQuery(name),
      };
    });

  return {
    events: eventPages,
    persons: personPages,
    eventBySlug: uniqueBySlug(eventPages, 'events'),
    personBySlug: uniqueBySlug(personPages, 'people'),
  };
}

/** A person page's list entry, without the lists of the page itself. */
export function personSummary(page: PersonPageData): PersonSummary {
  const { slug, name, nickname, photo, offices, victimOf } = page;
  return { slug, name, ...(nickname ? { nickname } : {}), ...(photo ? { photo } : {}), offices, victimOf };
}

/** An event page's list entry. */
export function eventSummary(page: EventPageData): EventSummary {
  const { slug, title, date, subtitle, category, categoryTag, style, nicknames } = page;
  return {
    slug,
    title,
    date,
    ...(subtitle ? { subtitle } : {}),
    ...(category ? { category } : {}),
    categoryTag,
    ...(style ? { style } : {}),
    ...(nicknames ? { nicknames } : {}),
  };
}
