import { EventCategory, EventCause } from '../models';
import { humanDateDiff } from './utils';

export interface EventCategoryInfo {
  key: EventCategory;
  /** The group, as its switch on the chart's toolbar names it. */
  label: string;
  /** The same switch when the toolbar is short of room — one word, so the four still read side by side. */
  short: string;
  /** One event of the group, as the chronicle tags its row. */
  tag: string;
  /** The same in the narrow category column of the Съдържание list. */
  shortTag: string;
  /** „предишното убийство“ — the tooltip's gap line ends on it. */
  previous: string;
}

/* The order the toolbar lists the switches in. Keyed by the `EventCategory`
   union, so a category in the data without an entry here does not compile. */
export const EVENT_CATEGORIES: readonly EventCategoryInfo[] = [
  { key: 'murder', label: 'Убийства', short: 'Убийства', tag: 'Убийство', shortTag: 'Убийство', previous: 'предишното убийство' },
  { key: 'attempt', label: 'Опити за убийство', short: 'Опити', tag: 'Опит за убийство', shortTag: 'Опит за убийство', previous: 'предишния опит за убийство' },
  /* Deaths that are no established killing and no suicide: heart attacks,
     crashes, disappearances, the bomb in Демби's guards' car. */
  {
    key: 'accident',
    label: 'Нещастни случаи',
    short: 'Инциденти',
    tag: 'Нещастен случай',
    shortTag: 'Нещастен случай',
    previous: 'предишния нещастен случай',
  },
  /* Official suicides; the doubts about them are in each event's comment. */
  {
    key: 'suicide',
    label: 'Самоубийства',
    short: 'Самоубийства',
    tag: 'Самоубийство',
    shortTag: 'Самоубийство',
    previous: 'предишното самоубийство',
  },
];

const BY_KEY: Record<EventCategory, EventCategoryInfo> = Object.fromEntries(EVENT_CATEGORIES.map((info) => [info.key, info])) as Record<
  EventCategory,
  EventCategoryInfo
>;

/* The hover card's line for an event's `cause`. Keyed by the union, so a
   cause without a label does not compile. */
const CAUSE_LABELS: Record<EventCause, string> = {
  самоубийство: 'Самоубийство (официална версия)',
  'здравословни причини': 'Здравословни причини',
  'нещастен случай': 'Нещастен случай',
  изчезване: 'Изчезване, обявен за мъртъв',
  взрив: 'Взрив',
};

export function eventCauseLabel(cause: EventCause | undefined): string | null {
  return cause ? CAUSE_LABELS[cause] : null;
}

export function eventCategoryTag(category: EventCategory | undefined): string | null {
  return category ? (BY_KEY[category]?.tag ?? null) : null;
}

export function eventCategoryShortTag(category: EventCategory | undefined): string | null {
  return category ? (BY_KEY[category]?.shortTag ?? null) : null;
}

/* An event is drawn while its category is on. An event with no category
   cannot be hidden by the switches. */
export function isEventShown(event: { category?: EventCategory }, hiddenCategories: ReadonlySet<EventCategory>): boolean {
  return !event.category || !hiddenCategories.has(event.category);
}

/* „1 месец и 3 дни от предишното убийство“ — how long before `event` the
   latest earlier event of any category happened, named by that event's
   category. Earlier means an earlier day: two events of one day are not each
   other's predecessor. Null for an uncategorised event, or the first one. */
export function sincePreviousEvent(
  event: { date: string; category?: EventCategory },
  events: readonly { date: string; category?: EventCategory }[]
): string | null {
  if (!event.category) return null;
  const at = new Date(event.date).getTime();
  let previous: { date: string; category?: EventCategory } | null = null;
  for (const other of events) {
    if (!other.category) continue;
    const otherAt = new Date(other.date).getTime();
    if (otherAt < at && (!previous || otherAt > new Date(previous.date).getTime())) previous = other;
  }
  if (!previous) return null;
  const parts = humanDateDiff(previous.date, event.date).split(', ');
  const gap = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} и ${parts.at(-1)}` : parts[0];
  return `${gap} от ${BY_KEY[previous.category!].previous}`;
}
