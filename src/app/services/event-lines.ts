import { EventStyleName, MagnitskyEvent, Source } from '../models';
import { sincePreviousEvent } from './event-categories';
import { PersonPhoto } from './person-photo';
import { PersonPill, eventPills } from './person-pill';

/** One event as `buildMarkLine` (chart/series.ts) takes it. */
export interface EventLineInput {
  name: string;
  subtitle?: string;
  /** „1 месец и 21 дни от предишното убийство“; null for the first event, or an uncategorised one. */
  sincePrevious: string | null;
  date: string;
  style?: EventStyleName;
  /** The victims' names — what a pick in the header search lights. */
  victims: string[];
  /** The victims' nicknames by name — „Мишо Бирата“ for Михаил Михов — shown in their pills. */
  nicknames?: Record<string, string>;
  persons: string[];
  /** Portraits for the tooltip pills — the victims first, then the tagged people — each with the person's age on the day. */
  personPills: PersonPill[];
  description?: string;
  comment?: string;
  sources: Source[];
}

/** An event beside its line input, so the chart can filter by the one and draw the other. */
export interface EventLine {
  event: MagnitskyEvent;
  input: EventLineInput;
}

/** The years narrowed to the events that carry one of `names` under `victims`;
    a year left with none goes. */
export function groupsOfVictims<Year, Event extends { victims?: readonly { name: string }[] }>(
  groups: readonly { year: Year; events: Event[] }[],
  names: ReadonlySet<string>
): { year: Year; events: Event[] }[] {
  return groups
    .map((group) => ({ year: group.year, events: group.events.filter((event) => event.victims?.some((victim) => names.has(victim.name))) }))
    .filter((group) => group.events.length > 0);
}

/** How many events the years hold between them. */
export function countGroupEvents(groups: readonly { events: readonly unknown[] }[]): number {
  return groups.reduce((total, group) => total + group.events.length, 0);
}

/**
 * Every event as the chart draws it, computed once at load. `sincePrevious`
 * is measured against every event, shown or not — the line names the previous
 * one's kind, so a hidden category still reads right — and the pills are
 * resolved against the roster. Neither changes after load, while the chart
 * asks for this list on every category switch, pick and chronicle click;
 * measuring the gaps is quadratic in the number of events, so doing it per
 * call cost about 14 ms each time.
 */
export function buildEventLines(events: readonly MagnitskyEvent[], people: readonly PersonPhoto[]): EventLine[] {
  const roster = nicknameRoster(events);
  return events.map((event) => ({
    event,
    input: {
      name: event.title,
      subtitle: event.subtitle,
      sincePrevious: sincePreviousEvent(event, events),
      date: event.date,
      style: event.style,
      victims: victimNamesOf(event),
      nicknames: nicknamesOf(event, roster),
      persons: event.persons ?? [],
      personPills: eventPills(victimNamesOf(event), event.persons ?? [], people, event.date, nicknamesOf(event, roster)),
      description: event.description,
      comment: event.comment,
      sources: event.sources,
    },
  }));
}

/** The victims' names, in order. */
export function victimNamesOf(event: MagnitskyEvent): string[] {
  return (event.victims ?? []).map((victim) => victim.name);
}

/** Every victim's nickname by name, across all events. */
export function nicknameRoster(events: readonly MagnitskyEvent[]): ReadonlyMap<string, string> {
  const roster = new Map<string, string>();
  for (const event of events) for (const victim of event.victims ?? []) if (victim.nickname) roster.set(victim.name, victim.nickname);
  return roster;
}

/**
 * The nicknames for an event's pills, by name: each victim's own, and for a
 * tagged person the nickname they carry as a victim elsewhere — Ева Михова's
 * events tag Михаил Михов, whose nickname „Мишо Бирата“ lives on his own death.
 */
export function nicknamesOf(event: MagnitskyEvent, roster?: ReadonlyMap<string, string>): Record<string, string> | undefined {
  const pairs: [string, string][] = [];
  for (const victim of event.victims ?? []) if (victim.nickname) pairs.push([victim.name, victim.nickname]);
  for (const name of event.persons ?? []) {
    const nickname = roster?.get(name);
    if (nickname && !pairs.some(([known]) => known === name)) pairs.push([name, nickname]);
  }
  return pairs.length ? Object.fromEntries(pairs) : undefined;
}

/** A run of a headline, and whether it is a nickname the headline names. */
export interface TitlePart {
  text: string;
  nickname: boolean;
}

/**
 * A headline cut where it names one of `nicknames`, so the nickname can take
 * its own colour: „Убийството на Мартин Божанов “, „– Нотариуса“. The dash that
 * opens a nickname goes with it, as it does after a name in the pills. Only
 * the event's own nicknames count — a dash that opens anything else („Случаят
 * „Петрохан“ – три тела…“) stays plain — and only as whole words in their own
 * case, so „Пчела“ lights neither „Пчеларов“ nor „пчела“.
 */
export function titleNicknameParts(title: string, nicknames: readonly string[]): TitlePart[] {
  const words = [...new Set(nicknames.filter(Boolean))]
    /* The longer first, so „Мишо Бирата“ wins over a „Мишо“ of someone else. */
    .sort((a, b) => b.length - a.length)
    .map((nickname) => nickname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return [{ text: title, nickname: false }];
  const pattern = new RegExp(`(?:[–—]\\s)?(?<![\\p{L}\\p{N}])(?:${words.join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const parts: TitlePart[] = [];
  let from = 0;
  for (const match of title.matchAll(pattern)) {
    if (match.index > from) parts.push({ text: title.slice(from, match.index), nickname: false });
    parts.push({ text: match[0], nickname: true });
    from = match.index + match[0].length;
  }
  if (from < title.length) parts.push({ text: title.slice(from), nickname: false });
  return parts;
}
