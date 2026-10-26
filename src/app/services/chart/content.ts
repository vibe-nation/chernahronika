import type { Election, Source } from '../../models';
import type { PersonPill } from '../person-pill';
import type { EventLineStyle } from './event-styles';

/* The contract between the three places that touch a gantt bar: the builder
   (`buildGanttChart` in series.ts), the renderer (`renderItem`, same file) and
   the highlight and dimming helpers in utils.ts that rewrite two of its slots.
   ECharts hands `renderItem` a bar as a flat value tuple read by index, so an
   index wrong in one place corrupts the picture silently — hence a name for
   every slot here, and a tuple type that pins their order. */

/** Which of the four states a bar is in — `value[V.sel]`. Written by the
    helpers in utils.ts, read by `renderItem`. */
export const SEL_NONE = 0;
export const SEL_SELECTED = 1;
export const SEL_DIMMED = 2;
export const SEL_RELATED = 3;
export type SelState = typeof SEL_NONE | typeof SEL_SELECTED | typeof SEL_DIMMED | typeof SEL_RELATED;

/** The slots of a bar's value tuple, by name. */
export const V = {
  /** Row on the category axis: the group's first row plus the bar's lane. */
  lane: 0,
  /** Start, epoch ms — UTC midnight of the civil day. */
  from: 1,
  /** End, epoch ms; `Date.now()` for an ongoing tenure. */
  to: 2,
  /** The name painted inside the bar, encoded — see `encodeLabel`. */
  label: 3,
  /** `'mandate'` for the rest-of-term stripe; `'null'` for an ordinary bar. */
  type: 4,
  /** `'gantt'`, or `'markLine'` for the black-bordered variant. */
  style: 5,
  /** 1 while the tenure is ongoing, else 0. */
  ongoing: 6,
  /** One of the `SEL_` states. */
  sel: 7,
  /** The opacity a `SEL_DIMMED` bar is drawn at. */
  dim: 8,
} as const;

export type GanttValue = [lane: number, from: number, to: number, label: string, type: string, style: string, ongoing: 0 | 1, sel: SelState, dim: number];

/* The label slot carries sentinels rather than the bare name: a missing name
   travels as the word `'null'` and a present one with an `@` on the end.
   They predate this module and are kept as they were; `decodeLabel` undoes
   both. */
export function encodeLabel(name: string | undefined): string {
  return name === undefined ? 'null' : `${name}@`;
}

export function decodeLabel(encoded: string): string {
  if (encoded === 'null') return '';
  return encoded.endsWith('@') ? encoded.slice(0, -1) : encoded;
}

/**
 * The fields the detail card reads, as the superset of what a bar and an
 * event line carry. One template serves both kinds, so everything only one of
 * them has is optional here; `GanttContent` and `EventContent` narrow it to
 * what each source actually provides.
 */
export interface DetailContent {
  /** The office-holder, the sanction or the event's title — '' for a rest-of-term bar. */
  name: string;
  chart?: 'gantt';
  id?: string;
  /** The row's institution on the roles grid; the sanctioned person on the Magnitsky grid. */
  group?: string;
  /** The row's full office name when its label abbreviates the institution
      (`fullTitle` in roles.json) — the hover tip on the card's role line. */
  groupTitle?: string;
  title?: string;
  /** An event's day, ISO `YYYY-MM-DD`. */
  date?: string;
  from?: number;
  to?: number;
  period?: [number, number];
  type?: string;
  info?: string;
  description?: string;
  comment?: string;
  sources?: Source[];
  photo?: string;
  /** Which heading the portrait belongs beside — see `buildGanttChart`. */
  photoOnGroup?: boolean;
  election?: Election;
  subtitle?: string;
  sincePrevious?: string | null;
  victims?: string[];
  /** The victims' nicknames by name, shown in their pills. */
  nicknames?: Record<string, string>;
  persons?: string[];
  personPills?: PersonPill[];
  lineStyle?: EventLineStyle;
}

/** What a gantt bar carries for the tooltip, the card and the selection logic. */
export interface GanttContent extends DetailContent {
  /** Unique per bar — group, name and start day — so a selection can be
      re-found by identity after the chart is rebuilt. */
  id: string;
  chart: 'gantt';
  group: string;
  period: [number, number];
  /** Epoch ms, UTC midnight of the civil day; `to` is `Date.now()` while ongoing. */
  from: number;
  to: number;
  info: string;
}

/** One data item of a gantt series, as `buildGanttChart` emits it and as
    `getOption()` hands it back. */
export interface GanttItem {
  content: GanttContent;
  name: string;
  value: GanttValue;
  itemStyle: { color: string };
}

/** What an event line carries — built by `buildMarkLineItems`. */
export interface EventContent extends DetailContent {
  date: string;
  lineStyle: EventLineStyle;
}
