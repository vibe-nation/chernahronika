import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  WritableSignal,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { NavigationComponent } from '../component/navigation/navigation.component';
import { TipDirective } from '../directives/tip.directive';
import { QuotesComponent } from '../component/quotes/quotes.component';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import * as echarts from 'echarts/core';
import { CustomChart, LineChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { ECharts } from 'echarts/core';
import { forkJoin } from 'rxjs';
import moment from 'moment';
import { DataService } from '../services/data.service';
import { SeoService } from '../services/seo.service';
import {
  TAG_HEADER_PREFIX,
  RelatedTenureRow,
  EventLinePaint,
  GanttSeriesData,
  dimGanttSeries,
  emphasisedLineNames,
  buildGanttCategories,
  buildSeries,
  groupsByTag,
  groupsOfPerson,
  highlightGanttSeries,
  latestTenureIn,
  markLineHaloId,
  closedLine,
  paintEventLineData,
  relatedTenuresIn,
} from '../services/chart/utils';
import { DetailContent, GanttContent, GanttItem, V } from '../services/chart/content';
import { resizeKeepingHover, resnapLinesOnHoverEnd } from '../services/chart/hover-state';
import { FlashHandle, flashLine, paintDimOpacity, paintLineOpacity, setLineHoverable } from '../services/chart/live-paint';
import { observeSettledSize } from '../services/chart/settled-resize';
import {
  EVENT_LINE_SERIES_ID,
  ROLES_MAX_VISIBLE_ROWS,
  ROLES_SERIES_ID,
  ROLES_SLIDER_ID,
  rolesWindowStart,
  timeline,
  XAXIS_ZOOM_ID,
} from '../services/chart/chart';
import { adjustImpreciseOverlaps } from '../services/utils';
import { latinSlug, nameKey } from '../services/translit';
import { clampDimOpacity, DimOpacities, readOpacityParam, writeOpacityParam } from '../services/opacity-param';
import { readPersonsParam, writePersonsParam } from '../services/person-param';
import { DetailCardBodyComponent } from '../component/detail-card-body/detail-card-body.component';
import { PersonPillComponent } from '../component/person-pill/person-pill.component';
import { buildMarkLineItems, eventTooltipHtml } from '../services/chart/series';
import { eventLineStyle } from '../services/chart/event-styles';
import { Election, EventCategory, MagnitskyEvent, PersonEntry } from '../models';
import { EVENT_CATEGORIES, eventCategoryTag, isEventShown, sincePreviousEvent } from '../services/event-categories';
import {
  EventLine,
  EventLineInput,
  buildEventLines,
  countGroupEvents,
  groupsOfVictims,
  nicknameRoster,
  nicknamesOf,
  TitlePart,
  titleNicknameParts,
  victimNamesOf,
} from '../services/event-lines';
import { withNamesakesApart } from '../services/namesakes';
import { PersonRosterEntry, SearchScope, collectPersonRoster, searchRoster } from '../services/person-roster';
import { attachElections } from '../services/elections';
import { PersonPhoto, initialsOf, personByExactName, toPersonRoster } from '../services/person-photo';
import { PersonPill, eventPills, toPersonPills } from '../services/person-pill';
import { RoleGroup, RoleOrder, applyOrder, moveRole, moveSection, readStoredOrder, reconcileOrder, sectionKeyOf, storeOrder } from '../services/role-order';

/* Only what the timeline draws: `line` series carry the event mark lines and
   the now line, the `custom` series the bars; the grid brings the time axis and
   its pointer, and the two data zooms scroll it. */
echarts.use([GridComponent, CanvasRenderer, LineChart, CustomChart, DataZoomComponent, TooltipComponent, MarkLineComponent]);

/* Hover colours for the clickable roles axis labels. Headers already render in
   blue, so they darken to ink instead. */
const AXIS_LABEL_HOVER = '#0b5fff';
const AXIS_LABEL_HEADER_HOVER = '#0f1115';

/* The dim slider's value IS the opacity (%) applied to every bar that is not
   lit — the rows outside the person filter, and, with nothing lit at all, the
   whole chart. Its bounds and step live in `services/opacity-param.ts`.
   The slider holds two of them, and `selectionLit` picks which one is in force:
   the resting look of the page, and how far the chart falls back once something
   is lit. One thumb still, because only one of the two can apply at a time —
   the reader moves it in the state they want to set, and it remembers both.
   That is why the idle default has to be 100: it is the page at rest, not how
   far a filter fades the others. */
const DIM_OPACITY_IDLE_DEFAULT = 100;
const DIM_OPACITY_SELECTED_DEFAULT = 40;
/* Survives a reload, like the institution filter below. The person filter
   deliberately does not — it is a per-visit reading state.
   `.v3` because the stored shape changed with the meaning: v1 was a percentage
   under the old "dim only what the filter excludes" rule, v2 the single number
   that applied to both states, and this one is the pair. A v2 number is read
   once and migrated (see `readStoredDimOpacity`) rather than dropped. */
const DIM_OPACITY_STORAGE_KEY = 'prehod.dimOpacity.v3';
const DIM_OPACITY_LEGACY_KEY = 'prehod.dimOpacity.v2';
/* The event lines have a pair of their own, on the pill's second track, under
   the same rule: at rest it is every line, once something is lit it is every
   line that is not. Lit means a person picked or clicked, and 10% all but
   clears the other lines from behind their own events. The lit value moved to it from 40%,
   hence v2: see `readStoredLineOpacity` for what happens to a stored v1 pair. */
const LINE_OPACITY_IDLE_DEFAULT = 100;
const LINE_OPACITY_SELECTED_DEFAULT = 10;
const LINE_OPACITY_STORAGE_KEY = 'prehod.lineOpacity.v2';
const LINE_OPACITY_LEGACY_KEY = 'prehod.lineOpacity.v1';
/* Names of the role groups left visible in the roles grid, as a JSON array. */
const SELECTED_ROLES_STORAGE_KEY = 'prehod.selectedRoles';
const CHRONICLE_PANEL_STORAGE_KEY = 'prehod.chroniclePanel';
/* '1' while the roles bars are drawn in grey shades instead of colour. */
const MONO_ROLES_STORAGE_KEY = 'prehod.monoRoles';
/* The event categories the reader has switched off, as a JSON array. Kept as
   the hidden ones rather than the shown, so a category added to the data later
   starts visible. */
const HIDDEN_CATEGORIES_STORAGE_KEY = 'prehod.hiddenEventCategories.v2';
/* The key before „Нещастни случаи и самоубийства“ split into „Нещастни
   случаи“ (`accident`) and „Самоубийства“ (`suicide`). Read once by
   `migrateHiddenCategories`, then removed. */
const HIDDEN_CATEGORIES_V1_STORAGE_KEY = 'prehod.hiddenEventCategories';
/* '1' while the „Хроники“ switch has the chronicle entries — the books,
   interviews and broadcasts drawn as `warning` lines, and the milestones
   (Живков's fall, NATO, the EU, the euro) drawn as `accent` lines — off the
   chart. */
const HIDE_CHRONICLES_STORAGE_KEY = 'prehod.hideChronicles';
/* The line styles that mark a chronicle entry, the events the „Хроники“
   switch takes off: the `warning` entries and the blue `accent` milestones. */
const CHRONICLE_EVENT_STYLES: ReadonlySet<string | undefined> = new Set(['warning', 'accent']);
/* The names last picked from a search, newest first, across visits — the
   list's first rows while the text is empty. One list per search: the
   header's victims under `victims`, the institutions panel's office-holders
   under `roles`. */
const RECENT_SEARCHES_STORAGE_KEY = 'prehod.recentSearches.v2';
const MAX_RECENT_SEARCHES = 5;

type RecentSearches = Record<SearchScope, readonly string[]>;
const NO_RECENT_SEARCHES: RecentSearches = { roles: [], victims: [] };
/* How far either side of an event a chronicle click zooms the time axis: a
   year each way is close enough to read the surrounding weeks and still shows
   the tenures the event falls in. */
const CHRONICLE_ZOOM_HALF_SPAN_MS = 365.25 * 24 * 60 * 60 * 1000;

/** The x window as ECharts holds it: percent of the time axis, start to end. */
interface XZoom {
  start: number;
  end: number;
}
/* How far inside the window's edges a picked person's events must sit to
   count as in view, and the margin a widened window leaves around them — a
   share of the window's width, or of the events' span when widening. */
const PICK_ZOOM_MARGIN = 0.04;
/* The least margin a widened window keeps, in percent of the axis, so two
   events a few days apart are not framed edge to edge. */
const PICK_ZOOM_MIN_PAD_PCT = 0.5;
/* A fallback only: the opening window is set from dates in `loadChart`. */
const DEFAULT_X_ZOOM: XZoom = { start: 95, end: 100 };
/* The page opens on the recent decades: from here to the axis end. */
const OPENING_FROM = '2006-01-01';
/* The time axis begins this many years before the earliest date in the data,
   so the first bar has room on its left. */
const AXIS_START_MARGIN_YEARS = 5;

/* The open detail card, mirrored into the query string so a reload — or a link
   pasted to someone else — comes back to the same card. Two shapes:

     ?type=event  &date=2003-11-29&name=Ubiystvoto-na-Boris-Arsov  an event (events.json)
     ?type=role   &date=2013-06-14&name=Predsedatel-na-DANS        a bar on the roles grid

   Both need a name beside the date. Two events can fall on one day, so an
   event's `name` is its title; a link without one (written before titles went
   in) still opens the first event of that day. A gantt bar needs its row,
   because a change of government starts a whole cabinet on one day: `name` is
   the row's group — the institution — which is what makes (name, date) unique.

   `name` is written transliterated (`services/translit.ts`): in Cyrillic every
   letter costs six characters of percent-encoding, which buries a shareable
   link in noise. It is only ever *read* back through `nameKey`, never reversed
   — the Latin→Cyrillic direction is lossy, and comparing forward-folded keys is
   exact. That also means a Cyrillic `name` still resolves.

   Only reader-visible identity goes in: no data index, because the roles filter
   and the reader's own row order both move indices around between visits. */
const SEL_PARAM_TYPE = 'type';
const SEL_PARAM_DATE = 'date';
const SEL_PARAM_NAME = 'name';

/* The people picked in the search, mirrored the same way (`services/person-param.ts`). */
const PERSONS_PARAM = 'persons';
/* The two sliders' values; see `services/opacity-param.ts`. */
const DIM_PARAM = 'dim';
const LINE_PARAM = 'line';

const SEL_TYPE_EVENT = 'event';
const SEL_TYPE_ROLE = 'role';

type SelectionType = typeof SEL_TYPE_EVENT | typeof SEL_TYPE_ROLE;

interface UrlSelection {
  type: SelectionType;
  /** ISO `YYYY-MM-DD`: the event's day, or the bar's first day. */
  date: string;
  /** Row group for a bar; title for an event, optional there. */
  name?: string;
}

const SELECTION_TYPES: readonly SelectionType[] = [SEL_TYPE_EVENT, SEL_TYPE_ROLE];

function readUrlSelection(params: ParamMap): UrlSelection | null {
  const type = params.get(SEL_PARAM_TYPE) as SelectionType | null;
  const date = params.get(SEL_PARAM_DATE);
  if (!type || !date || !SELECTION_TYPES.includes(type)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const name = params.get(SEL_PARAM_NAME) ?? undefined;
  /* A bar without its row cannot be resolved — half a link is no link. */
  if (type === SEL_TYPE_ROLE && !name) return null;
  return { type, date, name };
}

/* Gantt bars carry their start as an epoch, parsed from an ISO date and so
   pinned to UTC midnight; formatting it back in local time would slide the day
   for readers west of Greenwich. */
function isoDay(timestamp: number): string {
  return moment.utc(timestamp).format('YYYY-MM-DD');
}

const DIM_OPACITY_DEFAULTS: DimOpacities = { idle: DIM_OPACITY_IDLE_DEFAULT, selected: DIM_OPACITY_SELECTED_DEFAULT };
const LINE_OPACITY_DEFAULTS: DimOpacities = { idle: LINE_OPACITY_IDLE_DEFAULT, selected: LINE_OPACITY_SELECTED_DEFAULT };

/* A stored pair, each half falling back to its default when it is missing or
   not a number. Throws on a hand-edited key, into the caller's catch. */
function parseStoredOpacities(raw: string, defaults: DimOpacities): DimOpacities {
  const parsed = JSON.parse(raw);
  const idle = Number(parsed?.idle);
  const selected = Number(parsed?.selected);
  return {
    idle: Number.isFinite(idle) ? clampDimOpacity(idle) : defaults.idle,
    selected: Number.isFinite(selected) ? clampDimOpacity(selected) : defaults.selected,
  };
}

/* localStorage throws rather than returning null when it is unavailable
   (private mode, blocked site data), so every access is guarded: the slider
   keeps working, it just stops remembering. `JSON.parse` on a hand-edited key
   throws into the same catch. */
function readStoredDimOpacity(): DimOpacities {
  try {
    const raw = localStorage.getItem(DIM_OPACITY_STORAGE_KEY);
    if (raw !== null) return parseStoredOpacities(raw, DIM_OPACITY_DEFAULTS);
    /* A reader coming from the single-value slider keeps the look they set: it
       was in force in both states, so it becomes the resting value. The lit
       state takes the lower of it and the new default — never brighter than
       what they chose, or selecting something would light the chart up. */
    const legacy = localStorage.getItem(DIM_OPACITY_LEGACY_KEY);
    /* `Number(null)` is 0, not NaN — the absent key has to be ruled out before
       the conversion, or a first-time reader is migrated to the floor. */
    if (legacy !== null && Number.isFinite(Number(legacy))) {
      const idle = clampDimOpacity(Number(legacy));
      return { idle, selected: Math.min(idle, DIM_OPACITY_SELECTED_DEFAULT) };
    }
  } catch {
    /* Falls through to the defaults. */
  }
  return DIM_OPACITY_DEFAULTS;
}

function readStoredLineOpacity(): DimOpacities {
  try {
    const raw = localStorage.getItem(LINE_OPACITY_STORAGE_KEY);
    if (raw !== null) return parseStoredOpacities(raw, LINE_OPACITY_DEFAULTS);
    /* A reader from v1 keeps their resting value and takes the new lit one: v1
       stored both halves on any touch of the slider, so keeping its lit half
       would hide the new default from everyone who ever moved the thumb. */
    const legacy = localStorage.getItem(LINE_OPACITY_LEGACY_KEY);
    if (legacy !== null) return { ...LINE_OPACITY_DEFAULTS, idle: parseStoredOpacities(legacy, LINE_OPACITY_DEFAULTS).idle };
  } catch {
    /* Falls through to the defaults. */
  }
  return LINE_OPACITY_DEFAULTS;
}

function storeOpacities(key: string, value: DimOpacities): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Preference is lost on reload; nothing else depends on it. */
  }
}

/* `null` means "nothing remembered" — distinct from a remembered empty array,
   which is the legitimate state of a user who unticked every institution. */
function readStoredRoles(): string[] | null {
  try {
    const raw = localStorage.getItem(SELECTED_ROLES_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((name): name is string => typeof name === 'string');
  } catch {
    return null; // unavailable storage, or a value some older build wrote
  }
}

function storeRoles(names: ReadonlySet<string>): void {
  try {
    localStorage.setItem(SELECTED_ROLES_STORAGE_KEY, JSON.stringify([...names]));
  } catch {
    /* Filter is lost on reload; nothing else depends on it. */
  }
}

function readStoredRecentSearches(): RecentSearches {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY) ?? '{}');
    const names = (scope: SearchScope): readonly string[] => {
      const list: unknown = (parsed as Record<string, unknown> | null)?.[scope];
      return Array.isArray(list) ? list.filter((name): name is string => typeof name === 'string').slice(0, MAX_RECENT_SEARCHES) : [];
    };
    return { roles: names('roles'), victims: names('victims') };
  } catch {
    return NO_RECENT_SEARCHES;
  }
}

function storeRecentSearches(names: RecentSearches): void {
  try {
    localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(names));
  } catch {
    /* The list is lost on reload; nothing else depends on it. */
  }
}

function readStoredChroniclePanel(): boolean {
  try {
    const raw = localStorage.getItem(CHRONICLE_PANEL_STORAGE_KEY);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {
    /* fall through to the default */
  }
  /* A first visit starts with it closed; a remembered choice wins. */
  return false;
}

function storeChroniclePanel(open: boolean): void {
  try {
    localStorage.setItem(CHRONICLE_PANEL_STORAGE_KEY, open ? '1' : '0');
  } catch {
    /* Preference is lost on reload; nothing else depends on it. */
  }
}

function readStoredHideChronicles(): boolean {
  try {
    /* Off until the reader turns it on: only a stored '0' shows the chronicle entries. */
    return localStorage.getItem(HIDE_CHRONICLES_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function storeHideChronicles(hide: boolean): void {
  try {
    localStorage.setItem(HIDE_CHRONICLES_STORAGE_KEY, hide ? '1' : '0');
  } catch {
    /* Preference is lost on reload; nothing else depends on it. */
  }
}

function readStoredMonoRoles(): boolean {
  try {
    return localStorage.getItem(MONO_ROLES_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function storeMonoRoles(mono: boolean): void {
  try {
    localStorage.setItem(MONO_ROLES_STORAGE_KEY, mono ? '1' : '0');
  } catch {
    /* Preference is lost on reload; nothing else depends on it. */
  }
}

/* Everything shown unless the reader has turned it off: the events are the
   chart's own spine of dates, and a first visit should have them. Names the
   data no longer uses are dropped on read. Shared by the category buttons and
   the context menu, each under its own key. */
/* With nothing stored, `defaults` start hidden: those switches are off until
   the reader turns one on. A stored '[]' is a reader who turned them all on. */
function readStoredHidden<T extends string>(storageKey: string, known: readonly T[], defaults: readonly T[]): ReadonlySet<T> {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === null) return new Set(defaults);
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return new Set(defaults);
    return new Set(parsed.filter((key): key is T => typeof key === 'string' && (known as readonly string[]).includes(key)));
  } catch {
    return new Set(defaults);
  }
}

/* The categories switched off: only „Убийства“ is on at first. */
function readStoredHiddenCategories(): ReadonlySet<EventCategory> {
  migrateHiddenCategories();
  const keys = EVENT_CATEGORIES.map((info) => info.key);
  return readStoredHidden(
    HIDDEN_CATEGORIES_STORAGE_KEY,
    keys,
    keys.filter((key) => key !== 'murder')
  );
}

/* A reader who had the old combined group off had the suicides off with it:
   the split must not switch them on. Copies the old list under the new key
   with `suicide` beside `accident`, once, and drops the old key. */
function migrateHiddenCategories(): void {
  try {
    const old = localStorage.getItem(HIDDEN_CATEGORIES_V1_STORAGE_KEY);
    if (old === null) return;
    localStorage.removeItem(HIDDEN_CATEGORIES_V1_STORAGE_KEY);
    if (localStorage.getItem(HIDDEN_CATEGORIES_STORAGE_KEY) !== null) return;
    const parsed: unknown = JSON.parse(old);
    if (!Array.isArray(parsed)) return;
    const hidden = parsed.includes('accident') ? [...parsed, 'suicide'] : parsed;
    localStorage.setItem(HIDDEN_CATEGORIES_STORAGE_KEY, JSON.stringify(hidden));
  } catch {
    /* Storage off or the old value unreadable: the defaults apply. */
  }
}

function storeHidden(storageKey: string, hidden: ReadonlySet<string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...hidden]));
  } catch {
    /* Preference is lost on reload; nothing else depends on it. */
  }
}

/* "Бойко Борисов" → "Б. Борисов". Used where a name has to fit beside others
   on one line — the chronicle's people, the divider tokens; the full name
   stays in the tooltip. A shared surname makes two short forms collide, so
   anywhere the short form has to identify someone, use the full name. */
function shortPersonName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return full;
  return `${parts[0].charAt(0)}. ${parts[parts.length - 1]}`;
}

interface NormalisedEvent extends MagnitskyEvent {
  dayLabel: string;
  /** „Опит за убийство“ — the category's name for one event, or null. */
  categoryTag: string | null;
  /** The people tagged on the event, as the card prints them — portrait and
   *  their age on the day — but under the short name („В. Горанов“), so a row
   *  seats three of them on one line. */
  personPills: PersonPill[];
  /** The headline cut at the nicknames it names, so they take their colour. */
  titleParts: TitlePart[];
  /** The card its line shows on the chart, built on hover over the headline —
   *  with the people under their full names, as the chart prints them. */
  tooltip: () => string;
}

/* The panels of the right edge, one open at a time (`showOnly`). The roles
   filter is on the left edge and keeps its own state. */
type ReadingPanel = 'card' | 'person' | 'chronicle';

interface YearGroup {
  year: number;
  events: NormalisedEvent[];
}

interface RoleDescriptor {
  name: string;
  description: string;
}

interface RoleSection {
  /** Drop-list identity and `@for` track key; '' is the untagged bucket. */
  key: string;
  tag: string | null;
  roles: RoleDescriptor[];
}

/* The roles.json groups left unticked until the reader ticks them. */
const DEFAULT_OFF_ROLES: ReadonlySet<string> = new Set(['Заместници на главния прокурор', 'Заместник-председатели на ДАНС']);

/* Everything but `DEFAULT_OFF_ROLES` is selected by default. A remembered
   selection is intersected with what roles.json actually offers today, so a
   renamed or removed group drops out silently; if that leaves nothing while
   something *was* remembered, the names all went stale and the default is
   safer than an empty grid. */
function restoreRoleSelection(descriptors: readonly RoleDescriptor[]): ReadonlySet<string> {
  const all = descriptors.map((r) => r.name);
  const defaults = new Set(all.filter((name) => !DEFAULT_OFF_ROLES.has(name)));
  const stored = readStoredRoles();
  if (stored === null) return defaults;
  const known = new Set(all);
  const restored = stored.filter((name) => known.has(name));
  if (!restored.length && stored.length) return defaults;
  return new Set(restored);
}

/** One event of a name, as a mark in the line's own style. */
interface EventMark {
  color: string;
  dashed: boolean;
}

/** A roster entry dressed for the suggestion list. */
/** A row of the institutions panel's name search. */
interface RolesPersonSuggestion {
  name: string;
  tenures: number;
  photo?: string;
  initials: string;
  selected: boolean;
  /** One of the recent picks that lead the list while the text is empty. */
  recent: boolean;
  /** „Министър-председател · Министър на вътрешните работи“ */
  institutions: string;
}

interface PersonSuggestion extends PersonRosterEntry {
  short: string;
  photo?: string;
  initials: string;
  selected: boolean;
  /** One of the recent picks at the top of the list, rather than a victim the text found. */
  recent: boolean;
  /** One mark per event, where an office-holder's row shows a tenure count. */
  marks: readonly EventMark[];
  /** „3 събития: 2002, 2015, 2023“ — the marks' hover tip. */
  eventsTitle: string;
}

const NO_NAMES: ReadonlySet<string> = new Set();

/** How many suggestions are rendered before the list is cut off. */
const MAX_SUGGESTIONS = 40;

/* How the count's hover tip reads. */
function victimsCount(n: number): string {
  return `${n} ${n === 1 ? 'жертва' : 'жертви'}`;
}

/** How long each name stays in the teaser beside the search pill. */
const TEASER_INTERVAL_MS = 3500;

/* The empty field's prompt. One word, so it fits the shortened pill; the
   example names live in the teaser beside the pill (`TEASER_NAMES`). */
const SEARCH_PLACEHOLDER = 'Търси…';

/* The victims the teaser beside the pill turns through: people the chart is
   known for. Each is a query, resolved against the victims as the search
   would answer it — an exact name to that person, „Мишо Бирата“ (a nickname)
   to „Михаил Михов – Мишо Бирата“, as the search matches word by word. One
   that answers nobody is skipped. */
const TEASER_NAMES: readonly string[] = [
  'Виктория Маринова',
  'Георги Стоев',
  'Алексей Петров',
  'Илиян Филипов',
  'Ваньо Танов',
  'Ахмед Емин',
  'Мишо Бирата',
  'Красимир Каменов',
  'Иво Илиев',
  'Иво Стаменов',
  'Илия Павлов',
  'Емилиян Гебрев',
];

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** „3 събития: 2002, 2015, 2023“; empty for a name with none. */
function eventsTitleOf(events: readonly MagnitskyEvent[]): string {
  if (!events.length) return '';
  const years = events.map((event) => event.date.slice(0, 4));
  return `${events.length} ${events.length === 1 ? 'събитие' : 'събития'}: ${years.join(', ')}`;
}

@Component({
  selector: 'app-index',
  imports: [
    NgTemplateOutlet,
    NavigationComponent,
    NgxEchartsDirective,
    DetailCardBodyComponent,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    PersonPillComponent,
    TipDirective,
    QuotesComponent,
  ],
  templateUrl: './index.component.html',
  providers: [provideEchartsCore({ echarts })],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IndexComponent implements OnInit, OnDestroy {
  private readonly dataService = inject(DataService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly seo = inject(SeoService);

  readonly chart = signal<any>(null);
  readonly content = signal<DetailContent | null>(null);
  readonly selectedSeriesId = signal<string | null>(null);
  readonly selectedDataIndex = signal<number | null>(null);
  readonly selectedMarkLineName = signal<string | null>(null);
  /** Every other bar of the selected bar's person, for the detail panel's role list. */
  readonly relatedTenures = signal<RelatedTenureRow[]>([]);
  readonly items = signal<YearGroup[]>([]);
  readonly itemsCount = signal(0);
  readonly people = signal<readonly PersonPhoto[]>([]);
  readonly availableRoles = signal<RoleDescriptor[]>([]);
  readonly roleSections = signal<RoleSection[]>([]);
  readonly selectedRoles = signal<ReadonlySet<string>>(new Set());
  readonly rolesPanelOpen = signal(false);
  readonly chroniclePanelOpen = signal(readStoredChroniclePanel());
  /* The quotes under the chart are hidden for now; set to true to bring them back. */
  readonly showQuotes = false;
  readonly focusedRole = signal<string | null>(null);
  /* The slider's two values. `dimOpacity` below resolves the one in force, and
     every dimming call site reads that — the pair is written only here and by
     `setDimOpacity`. */
  private readonly dimOpacities = signal<DimOpacities>(readStoredDimOpacity());
  /* The same pair for the event lines, on the pill's second track; `lineOpacity`
     resolves it the same way. */
  private readonly lineOpacities = signal<DimOpacities>(readStoredLineOpacity());
  /* The toolbar switch after the slider: the roles bars in grey shades, so
     the event lines are the only colour on the chart. */
  readonly monoRoles = signal(readStoredMonoRoles());
  /* The category pills on the toolbar, and how many events each holds. */
  readonly eventCategories = EVENT_CATEGORIES;
  readonly hiddenCategories = signal<ReadonlySet<EventCategory>>(readStoredHiddenCategories());
  /* The „Хроники“ switch after the category pills: off takes the chronicle
     entries (`warning` and `accent` lines) off the chart and out of the chronicle. */
  readonly hideChronicles = signal(readStoredHideChronicles());
  /* Whether any switch on the toolbar has something off. */
  private readonly eventsFiltered = computed(() => this.hiddenCategories().size > 0 || this.hideChronicles());
  /* Whether the switches and the picks draw an event: while its category is
     on (and, for a chronicle entry, while the „Хроники“ switch is on), or
     while one of its victims is lit — a person picked from the search. A pick
     shows everything that happened to them, whatever the switches have off. */
  private readonly eventShownBySwitches = computed(() => {
    const hidden = this.hiddenCategories();
    const hideChronicles = this.hideChronicles();
    const lit = this.pickedPersons();
    return (event: MagnitskyEvent): boolean =>
      (isEventShown(event, hidden) && !(hideChronicles && CHRONICLE_EVENT_STYLES.has(event.style))) || !!event.victims?.some(({ name }) => lit.has(name));
  });
  /* The victims of the selected event line. While it is selected, everything
     else that happened to them is drawn and lit beside it — opening „Ало,
     Ваньо“ brings Мишо Бирата's death and Ваньо Танов's events on, whatever
     the switches have off — for as long as the selection stands. */
  private readonly selectedVictims = computed<ReadonlySet<string>>(() => {
    const title = this.selectedMarkLineName();
    if (!title) return NO_NAMES;
    const anchor = this.relatedAnchor();
    if (anchor?.titles.has(title)) return anchor.victims;
    const victims = this.pinnedEvents().find((event) => event.title === title)?.victims;
    return victims?.length ? new Set(victims.map(({ name }) => name)) : NO_NAMES;
  });
  /* The lit group the prev/next arrows are walking, held so a step keeps it:
     from „Ало, Ваньо“ to Мишо Бирата's death, that event's own victims would
     leave Ваньо Танов's death out. Holds while the selection stays in it. */
  private readonly relatedAnchor = signal<{ titles: ReadonlySet<string>; victims: ReadonlySet<string> } | null>(null);
  /* Whether an event is drawn: by the switches and picks, or as one of the
     selected event's victims' events. */
  private readonly eventShown = computed(() => {
    const bySwitches = this.eventShownBySwitches();
    const related = this.selectedVictims();
    if (!related.size) return bySwitches;
    return (event: MagnitskyEvent): boolean => bySwitches(event) || !!event.victims?.some(({ name }) => related.has(name));
  });
  /* The chronicle lists what the chart draws: a category switched off leaves
     both, so the switches work as the chronicle's group filter too. People
     picked from the search narrow it to their events alone — all of them,
     whatever the switches have off, as on the chart. A pick who is no event's
     victim has none, so the list says so rather than falling back to everything. */
  readonly visibleItems = computed<YearGroup[]>(() => {
    const picked = this.pickedPersons();
    if (picked.size) return groupsOfVictims(this.items(), picked);
    if (!this.eventsFiltered()) return this.items();
    const shown = this.eventShown();
    return this.items()
      .map((group) => ({ year: group.year, events: group.events.filter(shown) }))
      .filter((group) => group.events.length > 0);
  });
  /* The number on the chronicle switch: the rows the column lists right now. */
  readonly chronicleCount = computed(() => countGroupEvents(this.visibleItems()));
  /* The person column: a victim's events in the chronicle's form, opened from
     their chip in the search. The name is kept past closing, so the column
     keeps its contents while it slides shut. */
  readonly personPanel = signal<string | null>(null);
  readonly personPanelOpen = signal(false);
  /* The column's head: portrait, name and nickname. */
  readonly personPanelHead = computed(() => {
    const name = this.personPanel();
    if (!name) return null;
    return {
      name,
      nickname: this.personRoster().find((person) => person.name === name)?.nickname,
      photo: personByExactName(name, this.people())?.photo,
      initials: initialsOf(name),
    };
  });
  /* The chronicle's years narrowed to the events that carry the person under
     `victims` — all of them, whatever the category switches have off: the
     pick already keeps them on the chart. */
  readonly personPanelItems = computed<YearGroup[]>(() => {
    const name = this.personPanel();
    return name ? groupsOfVictims(this.items(), new Set([name])) : [];
  });
  readonly rolesLaneCount = signal(0);
  readonly rolesScrollStart = signal(0);
  readonly roleOrder = signal<RoleOrder>({ sections: [], roles: {} });
  /* The header's name search, over the victims of the events only — the
     office-holders have their own search in the institutions panel
     (`rolesPersonQuery`). Raw text for the input, normalised once for every
     comparison — Bulgarian casing, so the fold is explicit. */
  readonly personQuery = signal('');
  readonly personQueryNorm = computed(() => this.personQuery().trim().toLocaleLowerCase('bg'));
  readonly searchPlaceholder = SEARCH_PLACEHOLDER;
  /* Every person the chart can show. */
  private readonly personRoster = signal<readonly PersonRosterEntry[]>([]);
  /** Every name the header search can pick — which card pills are pressable. */
  readonly rosterNames = computed<ReadonlySet<string>>(() => new Set(this.personRoster().map((entry) => entry.name)));
  /** Names picked from the suggestions. Survives clearing the query — that is what
      makes the picks additive rather than a live re-filter of one search term. */
  readonly pickedPersons = signal<ReadonlySet<string>>(new Set());
  readonly searchOpen = signal(false);
  /** Index into `suggestions()` for keyboard navigation; -1 = nothing active. */
  readonly activeSuggestion = signal(-1);

  /* The victims' answer to the query; an empty query lists them all, so the
     field doubles as a way to see who is in the chart at all. */
  private readonly matchingRoster = computed(() => searchRoster(this.personRoster(), 'victims', this.personQueryNorm()));
  /* The names the query reaches — what the field's count adds up. */
  readonly personMatches = computed<readonly string[]>(() => (this.personQueryNorm() ? this.matchingRoster().map((entry) => entry.name) : []));
  /* The same query asked of the office-holders. When no victim answers it,
     this is the nudge — „няма · Длъжности: 2“ — that sends the reader to the
     institutions panel's own search rather than reading as a miss. */
  readonly officeHolderCount = computed(() => {
    const q = this.personQueryNorm();
    return q ? searchRoster(this.personRoster(), 'roles', q).length : 0;
  });
  /* The lines thickened while the reader types: the events of the listed
     names — a victim's row is their lines, so the list and the chart say the
     same thing. The bars never answer the text: typing „Петров“ for a victim
     should not light Валентин Петров's bar. */
  private readonly queryEventNames = computed<ReadonlySet<string>>(() => {
    if (!this.personQueryNorm()) return NO_NAMES;
    const names = new Set<string>();
    for (const entry of this.matchingRoster().slice(0, MAX_SUGGESTIONS)) {
      for (const event of entry.events) names.add(event.title);
    }
    return names;
  });
  /* The events of the lit people — a picked victim's — thickened for as long as the pick stands, the way their
     bars stay lit. This is what picking „Алексей Петров“ draws: his three
     lines, however the window is framed. */
  private readonly pickedEventNames = computed<ReadonlySet<string>>(() => {
    const lit = this.pickedPersons();
    if (!lit.size) return NO_NAMES;
    const names = new Set<string>();
    for (const event of this.pinnedEvents()) {
      if (event.victims?.some(({ name }) => lit.has(name))) names.add(event.title);
    }
    return names;
  });
  /* The other events of the selected event's victims, lit beside it. */
  private readonly relatedEventNames = computed<ReadonlySet<string>>(() => {
    const related = this.selectedVictims();
    if (!related.size) return NO_NAMES;
    const selected = this.selectedMarkLineName();
    const names = new Set<string>();
    for (const event of this.pinnedEvents()) {
      if (event.title !== selected && event.victims?.some(({ name }) => related.has(name))) names.add(event.title);
    }
    return names;
  });
  /** Every event line lit by the search, a pick or the selection's victims — what `linesPaint` draws beside the selection. */
  private readonly litEventNames = computed<ReadonlySet<string>>(
    () => new Set([...this.queryEventNames(), ...this.pickedEventNames(), ...this.relatedEventNames()])
  );

  readonly searchMatchCount = computed(() => this.personMatches().length);
  readonly searchMisses = computed(() => this.personQueryNorm().length > 0 && this.searchMatchCount() === 0);
  /* The count's hover tip, spelling out what the number counts. On a miss the
     office-holders answer it says where the name is: side panels can squeeze
     the pill until the header's reset covers that half of the count. */
  readonly searchCountTitle = computed(() => {
    const hits = this.searchMatchCount();
    if (hits) return victimsCount(hits);
    const holders = this.officeHolderCount();
    return holders ? `Длъжности: ${holders} — търсете ги в панела „Институции“` : 'Нищо с това име — нито длъжностно лице, нито жертва';
  });

  /* The names last picked, newest first, kept across visits — a list per
     search: the header's victims here, the institutions panel's office-holders
     under `roles`. Only names the roster still holds are listed. */
  private readonly recentSearches = signal<RecentSearches>(readStoredRecentSearches());
  private readonly recentNames = computed(() => this.recentSearches().victims);
  private readonly recentEntries = computed<readonly PersonRosterEntry[]>(() => {
    const roster = this.personRoster();
    return this.recentNames().flatMap((name) => roster.find((entry) => entry.name === name) ?? []);
  });
  /* The victims' answer to the text, less the recent picks that lead the
     list while the text is empty — a name is listed once. */
  private readonly scopeSuggestions = computed<readonly PersonRosterEntry[]>(() => {
    if (this.personQueryNorm()) return this.matchingRoster();
    const recent = new Set(this.recentNames());
    return this.matchingRoster().filter((entry) => !recent.has(entry.name));
  });

  /* One list: the recent picks first while the text is empty, then the
     victims, so the arrow keys walk both and every option's id is its index. */
  readonly suggestions = computed<PersonSuggestion[]>(() => {
    const people = this.people();
    const picked = this.pickedPersons();
    const dress = (entry: PersonRosterEntry, recent: boolean): PersonSuggestion => ({
      ...entry,
      /* Exact match only: `personByName` also matches a bare surname, which
         across ~200 office-holders would hand the wrong face to a namesake. */
      photo: personByExactName(entry.name, people)?.photo,
      initials: initialsOf(entry.name),
      short: shortPersonName(entry.name),
      selected: picked.has(entry.name),
      recent,
      marks: entry.events.map((event) => {
        const line = eventLineStyle(event.style);
        return { color: line.color, dashed: line.type === 'dashed' };
      }),
      eventsTitle: eventsTitleOf(entry.events),
    });
    const recent = this.personQueryNorm() ? [] : this.recentEntries().map((entry) => dress(entry, true));
    return [
      ...recent,
      ...this.scopeSuggestions()
        .slice(0, MAX_SUGGESTIONS)
        .map((entry) => dress(entry, false)),
    ];
  });
  /** A list with nothing in it isn't drawn: on a miss the field's count speaks alone. */
  readonly suggestionsShown = computed(() => this.searchOpen() && this.suggestions().length > 0);
  /** How many recent picks lead the list — the index of the first victim's row. */
  readonly recentCount = computed(() => (this.personQueryNorm() ? 0 : this.recentEntries().length));
  readonly suggestionOverflow = computed(() => Math.max(0, this.scopeSuggestions().length - MAX_SUGGESTIONS));

  /* The institutions panel's own name search: the office-holders only, its own
     text, so typing there leaves the header field alone. While the field has
     focus or text its list takes the place of the institutions list; a pick
     lights the person as a header pick does, and the list comes back. */
  readonly rolesPersonQuery = signal('');
  private readonly rolesPersonQueryNorm = computed(() => this.rolesPersonQuery().trim().toLocaleLowerCase('bg'));
  readonly rolesPersonActive = signal(-1);
  /* Focus in the field: with no text, the office-holders last picked lead
     the list and every other one follows, as the header lists the victims. */
  readonly rolesPersonOpen = signal(false);
  private readonly rolesRecentEntries = computed<readonly PersonRosterEntry[]>(() => {
    const roster = this.personRoster();
    return this.recentSearches().roles.flatMap((name) => roster.find((entry) => entry.name === name && entry.tenures > 0) ?? []);
  });
  /** How many recent picks lead the list — the index of the first other office-holder's row. */
  readonly rolesRecentCount = computed(() => (this.rolesPersonQueryNorm() ? 0 : this.rolesRecentEntries().length));
  /* The office-holders' answer to the text — all of them while it is empty,
     less the recent picks that lead the list then, so a name is listed once. */
  private readonly rolesScopeSuggestions = computed<readonly PersonRosterEntry[]>(() => {
    const q = this.rolesPersonQueryNorm();
    const hits = searchRoster(this.personRoster(), 'roles', q);
    if (q) return hits;
    const recent = new Set(this.rolesRecentEntries().map((entry) => entry.name));
    return hits.filter((entry) => !recent.has(entry.name));
  });
  /* One list, the header's shape: the recent picks first while the text is
     empty, then the office-holders, so the arrow keys walk both and every
     option's id is its index. Empty while the list is shut, so the rows are
     only dressed for a list that shows. */
  readonly rolesPersonSuggestions = computed<RolesPersonSuggestion[]>(() => {
    if (!this.rolesPersonQuery() && !this.rolesPersonOpen()) return [];
    const people = this.people();
    const picked = this.pickedPersons();
    const dress = (entry: PersonRosterEntry, recent: boolean): RolesPersonSuggestion => ({
      name: entry.name,
      tenures: entry.tenures,
      photo: personByExactName(entry.name, people)?.photo,
      initials: initialsOf(entry.name),
      selected: picked.has(entry.name),
      recent,
      /* Where they sat, so two namesakes read apart. */
      institutions: groupsOfPerson(this.roles, entry.name).join(' · '),
    });
    const recent = this.rolesPersonQueryNorm() ? [] : this.rolesRecentEntries().map((entry) => dress(entry, true));
    return [
      ...recent,
      ...this.rolesScopeSuggestions()
        .slice(0, MAX_SUGGESTIONS)
        .map((entry) => dress(entry, false)),
    ];
  });
  /** The list has taken the institutions list's place: text in the field (a
      miss says so in the list), or focus with someone to offer. */
  readonly rolesPersonListShown = computed(() => !!this.rolesPersonQuery() || this.rolesPersonSuggestions().length > 0);
  /* The picks the panel lists under its search: the office-holders among
     them, in pick order — a victim picked in the header has no row here. */
  readonly rolesPanelPicks = computed(() => {
    const holders = new Set(
      this.personRoster()
        .filter((entry) => entry.tenures > 0)
        .map((entry) => entry.name)
    );
    return this.pickedPills().filter((pill) => holders.has(pill.name));
  });
  /* The institutions the panel's picks sat in; null with nobody picked. The
     list paints those rows in the pick colour, so the reader sees where the
     people they looked up served, the rest of the list left as it was. */
  readonly rolesOfPanelPicks = computed<ReadonlySet<string> | null>(() => {
    const picks = this.rolesPanelPicks();
    if (!picks.length) return null;
    return new Set(picks.flatMap((pill) => groupsOfPerson(this.roles, pill.name)));
  });
  readonly rolesPersonOverflow = computed(() => Math.max(0, this.rolesScopeSuggestions().length - MAX_SUGGESTIONS));

  /* The picked people, in the order they were picked — a Set keeps it. The
     header shows the victims among them (`headerPills`), the institutions
     panel the office-holders (`rolesPanelPicks`). */
  readonly pickedPills = computed(() =>
    Array.from(this.pickedPersons()).map((name) => ({
      name,
      /* A victim's nickname, as the suggestion row showed it when picked. */
      nickname: this.personRoster().find((person) => person.name === name)?.nickname,
      short: shortPersonName(name),
      photo: personByExactName(name, this.people())?.photo,
      initials: initialsOf(name),
    }))
  );

  /* The header's tokens: the picked victims, the newest by the caret, the one
     Backspace takes back. Someone both a victim and an office-holder shows
     here and in the panel. */
  readonly headerPills = computed(() => {
    const victims = new Set(
      this.personRoster()
        .filter((entry) => entry.events.length > 0)
        .map((entry) => entry.name)
    );
    return this.pickedPills().filter((pill) => victims.has(pill.name));
  });

  /* The teaser beside the pill: one name of `TEASER_NAMES` at a time, in a
     random order, turning every few seconds. A press picks it, as the
     suggestion list would. It holds still only while the pointer rests on it
     (`teaserHovered`), and a hidden tab skips the turns. */
  private readonly teaserPool = computed(() => {
    const roster = this.personRoster();
    const seen = new Set<string>();
    const pool = TEASER_NAMES.flatMap((query) => {
      const hits = searchRoster(roster, 'victims', query.toLocaleLowerCase('bg'));
      const exact = hits.find((entry) => entry.name === query);
      return exact ? [exact] : hits;
    });
    return shuffled(pool.filter((entry) => !seen.has(entry.name) && seen.add(entry.name)));
  });
  private readonly teaserIndex = signal(0);
  readonly teaser = computed(() => {
    const pool = this.teaserPool();
    if (!pool.length) return null;
    const entry = pool[this.teaserIndex() % pool.length];
    return {
      name: entry.name,
      nickname: entry.nickname,
      photo: personByExactName(entry.name, this.people())?.photo,
      initials: initialsOf(entry.name),
    };
  });
  /* Where the picks go: it gives way to them, and to a query being typed. */
  readonly teaserShown = computed(() => !!this.teaser() && !this.headerPills().length && !this.personQuery());
  private teaserTimer: ReturnType<typeof setInterval> | null = null;
  /* Asked of the browser at each turn rather than kept from mouseenter and
     mouseleave: the button goes away under a resting pointer — a press picks
     it, and the token's ✕ that takes the pick back sits where it was — and
     the leave never came, so a kept flag froze the names for good. `:hover`
     is only ever the pointer that is there now. A touch screen keeps `:hover`
     on the last element tapped, so it holds nothing there. */
  private readonly teaserButton = viewChild<ElementRef<HTMLButtonElement>>('teaserButton');
  private teaserHovered(): boolean {
    const button = this.teaserButton()?.nativeElement;
    return !!button && matchMedia('(hover: hover)').matches && button.matches(':hover');
  }

  /* Whether anything on the chart is lit, which is what decides which half of
     the dim slider is in force. Two kinds of thing count, and they are the two
     kinds the reader would call a selection: an open card — a bar or an event
     line — and a lit person, whether they were lit by a
     divider token or the name search. The search
     counts through its matches rather than through the query text: a query
     that matches nobody lights nothing, and the chart should stay at rest
     rather than fall back behind a filter that caught no one. A query asked
     of the victims lights their lines, and the bars fall back behind them
     exactly as they do behind a clicked line. */
  readonly selectionLit = computed(
    () => !!this.selectedSeriesId() || !!this.selectedMarkLineName() || this.pickedPersons().size > 0 || this.personMatches().length > 0
  );
  /** The opacity every un-lit bar is drawn at right now, as a percentage. */
  readonly dimOpacity = computed(() => (this.selectionLit() ? this.dimOpacities().selected : this.dimOpacities().idle));
  /* The hover tip carries what the label no longer says: which of the two
     values the thumb is on, and what the other one is set to. */
  readonly dimSliderTitle = computed(() =>
    this.selectionLit()
      ? `Прозрачност на незасветените ленти при избран елемент (${this.dimOpacities().selected}%). Без избор: ${this.dimOpacities().idle}%.`
      : `Прозрачност на цялата графика без избран елемент (${this.dimOpacities().idle}%). При избор: ${this.dimOpacities().selected}%.`
  );
  /** The opacity every un-lit event line is drawn at right now, as a percentage. */
  readonly lineOpacity = computed(() => (this.selectionLit() ? this.lineOpacities().selected : this.lineOpacities().idle));
  readonly lineSliderTitle = computed(() =>
    this.selectionLit()
      ? `Прозрачност на незасветените линии на събития при избран елемент (${this.lineOpacities().selected}%). Без избор: ${this.lineOpacities().idle}%.`
      : `Прозрачност на всички линии на събития без избран елемент (${this.lineOpacities().idle}%). При избор: ${this.lineOpacities().selected}%.`
  );
  /** Whether the header's „Изчисти“ has anything left to do. */
  readonly canClearAll = computed(
    () =>
      !!this.personQuery() ||
      this.pickedPersons().size > 0 ||
      !!this.content() ||
      !!this.selectedSeriesId() ||
      !!this.selectedMarkLineName() ||
      this.personPanelOpen() ||
      this.chroniclePanelOpen() ||
      (this.rolesPanelOpen() && this.rolesPanelDismissable())
  );
  readonly noRolesSelected = computed(() => this.selectedRoles().size === 0);
  /* The row labels are the only way back into this panel, so it must stay
     open while no institution is selected — otherwise there is nothing left
     to click and the filter becomes unreachable. */
  readonly rolesPanelDismissable = computed(() => !this.noRolesSelected());
  readonly showScrollRail = computed(() => this.rolesLaneCount() > ROLES_MAX_VISIBLE_ROWS);
  readonly rolesVisibleLabel = computed(() => {
    const total = this.rolesLaneCount();
    if (total <= ROLES_MAX_VISIBLE_ROWS) return '';
    const start = this.rolesScrollStart() + 1;
    const end = Math.min(total, start + ROLES_MAX_VISIBLE_ROWS - 1);
    return `${start}–${end} / ${total}`;
  });
  @ViewChild('rolesPanelList') private rolesPanelListRef?: ElementRef<HTMLElement>;
  @ViewChild('personSearchInput') private personSearchInputRef?: ElementRef<HTMLInputElement>;
  @ViewChild('rolesPersonInput') private rolesPersonInputRef?: ElementRef<HTMLInputElement>;

  private chartInstance: ECharts | null = null;
  private roles: RoleGroup[] = [];
  /* A signal rather than a field: the lit people's lines derive from it. */
  private readonly pinnedEvents = signal<readonly MagnitskyEvent[]>([]);
  /* The same events as the chart draws them, prepared once at load — see
     `buildEventLines`. The category switches and the picks only choose which
     of these go on the chart. */
  private eventLines: readonly EventLine[] = [];
  /* What the chart draws right now, kept here so an interaction can work out
     every change it needs and send one `setOption` (`commit`). Reading the
     option back out of ECharts is a deep clone of all of it, and ECharts
     re-runs `renderItem` for every visible bar on every `setOption`, so the
     number of calls per interaction is its cost: a click used to make three
     and a keystroke two. */
  private ganttSeries: GanttSeriesData[] = [];
  /* The event lines' data items as built; `content.lineStyle` is the base
     every repaint starts from. */
  private lineData: any[] = [];
  /* The selected victims `lineData` was built for — see `linesPaint`. */
  private lineDataVictims: ReadonlySet<string> = NO_NAMES;
  /* The time axis's full range, which the zoom percentages are measured against. */
  private axisRange: { minTs: number; maxTs: number } | null = null;
  /* A selection read off the query string, held until both the data and the
     chart instance exist — they arrive in either order. */
  private pendingSelection: UrlSelection | null = null;
  /* Picks read off the query string, whose events the window has yet to reach
     — lit from the first frame, but the window needs the chart. */
  private pendingPicks: readonly string[] = [];
  /* The selection the URL carries, which `writeUrl` writes beside the picks. */
  private urlSelection: UrlSelection | null = null;
  private hoveredAxisLabel: { el: any; fill: string } | null = null;
  /* Ends the chart's resize watch — see `onChartInit`. */
  private stopResizeWatch: (() => void) | null = null;

  onChartInit(chart: unknown): void {
    this.chartInstance = chart as ECharts;
    const c = chart as any;
    /* The chart follows its box's size itself, once the box has settled:
       the panels slide open over 300 ms and ngx-echarts' own watch
       (`autoResize`, off in the template) resized the chart three times
       along the way, each a full render — now it is one, when the slide
       ends; a window drag is one per pause. */
    this.stopResizeWatch?.();
    this.stopResizeWatch = observeSettledSize(c.getDom(), () => {
      resizeKeepingHover(c);
      this.startPendingFlash();
    });
    c.getZr().on('click', (event: any) => {
      /* A click on the empty chart lets go of everything lit: the selection —
         an open card, or a bar or line left lit without one — every person
         picked from a search, and the search text that lights bars or lines. */
      if (event.target) return;
      this.clearHighlights();
    });
    c.getZr().on('globalout', () => this.clearAxisLabelHover());
    /* Only the axis labels need a hand on hover. An event line under the
       cursor is thickened by ECharts itself, through the markLine's emphasis
       state (`buildMarkLine`) — never through a setOption, which re-renders
       every series on the chart and froze the pointer for 50–70 ms on each
       line it crossed. */
    c.on('mouseover', (params: any) => {
      if (params?.componentType !== 'yAxis' || params.targetType !== 'axisLabel') return;
      const isHeader = typeof params.value === 'string' && params.value.startsWith(TAG_HEADER_PREFIX);
      this.setAxisLabelHover(params.event?.target, isHeader);
    });
    c.on('mouseout', (params: any) => {
      if (params?.componentType === 'yAxis' && params.targetType === 'axisLabel') this.clearAxisLabelHover();
    });
    resnapLinesOnHoverEnd(c);

    /* Deferred: ngx-echarts emits chartInit *before* it pushes the option in,
       so the series a link has to be resolved against are one tick away. */
    if (this.pendingSelection || this.pendingPicks.length) setTimeout(() => this.restorePendingUrl());
  }

  /* Axis labels have no emphasis state in ECharts, so hover is applied by
     recolouring the zrender text element itself — cheaper than a setOption
     round-trip per mouse move, and nothing else competes for that style.
     The element's own `fill` wins over the `rich.tag` colour, so taxonomy
     headers — already blue — darken to ink instead of shifting hue. */
  private setAxisLabelHover(el: any, isHeader: boolean): void {
    if (!el?.setStyle || this.hoveredAxisLabel?.el === el) return;
    this.clearAxisLabelHover();
    this.hoveredAxisLabel = { el, fill: el.style?.fill };
    el.setStyle({ fill: isHeader ? AXIS_LABEL_HEADER_HOVER : AXIS_LABEL_HOVER });
  }

  private clearAxisLabelHover(): void {
    const hovered = this.hoveredAxisLabel;
    if (!hovered) return;
    this.hoveredAxisLabel = null;
    if (!hovered.el.__zr) return; // element was discarded by a chart rebuild
    hovered.el.setStyle({ fill: hovered.fill });
  }

  onChartClick(event: any): void {
    if (event.componentType === 'yAxis' && event.targetType === 'axisLabel') {
      this.onRoleLabelClick(event.value);
      return;
    }

    if (!event.data?.content) return;

    const seriesId: string | undefined = event.seriesId;
    const dataIndex: number | undefined = event.dataIndex;

    if (seriesId?.startsWith('gantt-') && typeof dataIndex === 'number') {
      /* A second click on the open bar closes it; on a bar whose card was
         closed, it reopens the card. */
      if (this.selectedSeriesId() === seriesId && this.selectedDataIndex() === dataIndex && this.content()) {
        this.onCloseDetails();
        return;
      }
      this.selectGanttBar(seriesId, dataIndex, event.data.content);
      return;
    }

    if (seriesId?.startsWith('line-')) {
      const name: string | undefined = event.data?.name ?? event.data?.content?.name;
      if (!name) return;
      /* A second click on the open line closes it; on a line the chronicle
         only focused, it opens the card the first click would have. */
      if (this.selectedMarkLineName() === name && this.content()) {
        this.onCloseDetails();
        return;
      }
      this.selectedMarkLineName.set(name);
      this.selectedSeriesId.set(null);
      this.selectedDataIndex.set(null);
      this.relatedTenures.set([]);
      this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
      this.writeUrlSelection(this.eventSelection(name, event.data?.content?.date));
      this.openContent(event.data.content);
    }
  }

  /** Re-selects a bar found in the detail panel's related-roles list — the same
   *  path as clicking it directly on the chart. */
  onSelectRelatedTenure(row: Pick<RelatedTenureRow, 'seriesId' | 'dataIndex'>): void {
    const item = this.ganttSeries.find((s) => s.id === row.seriesId)?.data[row.dataIndex];
    if (!item?.content) return;
    this.selectGanttBar(row.seriesId, row.dataIndex, item.content);
  }

  private selectGanttBar(seriesId: string, dataIndex: number, content: GanttContent): void {
    this.selectedSeriesId.set(seriesId);
    this.selectedDataIndex.set(dataIndex);
    this.selectedMarkLineName.set(null);
    this.writeUrlSelection(
      typeof content?.from === 'number' && content?.group ? { type: SEL_TYPE_ROLE, date: isoDay(content.from), name: latinSlug(content.group) } : null
    );
    /* One update for all of it: the highlight, the lines' fallback and the
       window shift — see `commit`. */
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom: this.focusGanttBar(seriesId, dataIndex) });
    this.relatedTenures.set(relatedTenuresIn(this.ganttSeries, seriesId, dataIndex));
    this.openContent(content);
  }

  /* Brings a just-selected bar into the visible area: the roles slider when its
     lane is scrolled out of the window (moved here and now, as its own action),
     and the x window when its period is out of the time range, handed back for
     the caller's commit. Both move only when needed, so clicking a bar that is
     already on screen never shifts the view; `always` is the panel's locate
     button, which centres the window regardless. */
  private focusGanttBar(seriesId: string, dataIndex: number, always = false): XZoom | null {
    const bar = this.ganttSeries.find((s) => s.id === seriesId)?.data[dataIndex];
    if (!bar) return null;
    if (seriesId === ROLES_SERIES_ID) this.scrollRolesLaneIntoView(bar.value[V.lane]);
    return this.centerZoomOnRange(bar.content.from, bar.content.to, always);
  }

  /* The panel's „Покажи на графиката“ button. The reader has panned or zoomed
     away from what the card describes and wants it back in view: a bar's lane
     is scrolled to and the time window centred on its period, an event's on
     its date. Unlike the reveal on selection this always moves the window — the
     click is the request — and it keeps the zoom width, so no context is lost. */
  focusSelection(): void {
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    if (seriesId && dataIndex !== null) {
      this.commit({ zoom: this.focusGanttBar(seriesId, dataIndex, true) });
      return;
    }
    if (this.selectedMarkLineName()) {
      this.commit({ zoom: this.centerZoomOnDate(this.content()?.date, true) });
    }
  }

  /* Minimal scroll: a lane above the slider window lands at its top, one below
     at its bottom. `rolesScrollStart` is where the slider stands — kept in
     step by `scrollRolesTo` and the datazoom event. */
  private scrollRolesLaneIntoView(lane: number): void {
    const start = rolesWindowStart(lane, this.rolesScrollStart(), this.rolesLaneCount());
    if (start !== this.rolesScrollStart()) this.scrollRolesTo(start);
  }

  private openContent(content: DetailContent): void {
    this.showOnly('card');
    this.content.set(content);
  }

  /* The right edge reads one thing at a time: whatever opens there shuts the
     other two, and a ✕ then leaves the edge empty rather than handing it back.
     A card shut this way is a card shut by its ✕: the selection stays lit. The
     chronicle's stored preference is untouched — only the reader's own switch
     and ✕ write it — so a reload still lands where they left it. */
  private showOnly(panel: ReadingPanel): void {
    if (panel !== 'card') this.content.set(null);
    if (panel !== 'person') this.personPanelOpen.set(false);
    if (panel !== 'chronicle') this.chroniclePanelOpen.set(false);
  }

  ngOnDestroy(): void {
    if (this.teaserTimer) clearInterval(this.teaserTimer);
    this.teaserTimer = null;
    this.stopResizeWatch?.();
    this.stopResizeWatch = null;
    this.stopClosedFlash();
  }

  onChartDataZoom(): void {
    this.syncRolesScrollStart();
  }

  private syncRolesScrollStart(): void {
    if (!this.chartInstance) return;
    const option: any = this.chartInstance.getOption();
    const slider = option.dataZoom?.find((dz: any) => dz?.id === ROLES_SLIDER_ID || (dz?.type === 'slider' && dz?.orient === 'vertical'));
    this.rolesScrollStart.set(slider?.startValue ?? 0);
  }

  scrollRoles(direction: -1 | 1): void {
    this.scrollRolesTo(this.rolesScrollStart() + direction * ROLES_MAX_VISIBLE_ROWS);
  }

  private scrollRolesTo(target: number): void {
    if (!this.chartInstance) return;
    const total = this.rolesLaneCount();
    if (total <= ROLES_MAX_VISIBLE_ROWS) return;
    const span = ROLES_MAX_VISIBLE_ROWS - 1;
    const maxStart = Math.max(0, total - 1 - span);
    const nextStart = Math.max(0, Math.min(maxStart, target));
    this.chartInstance.dispatchAction({
      type: 'dataZoom',
      dataZoomId: ROLES_SLIDER_ID,
      startValue: nextStart,
      endValue: nextStart + span,
    });
    this.rolesScrollStart.set(nextStart);
  }

  onScrollRailKey(event: KeyboardEvent): void {
    const total = this.rolesLaneCount();
    if (total <= ROLES_MAX_VISIBLE_ROWS) return;
    const span = ROLES_MAX_VISIBLE_ROWS - 1;
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault();
        this.scrollRolesTo(this.rolesScrollStart() - 1);
        return;
      case 'ArrowDown':
        event.preventDefault();
        this.scrollRolesTo(this.rolesScrollStart() + 1);
        return;
      case 'PageUp':
        event.preventDefault();
        this.scrollRoles(-1);
        return;
      case 'PageDown':
      case ' ':
        event.preventDefault();
        this.scrollRoles(1);
        return;
      case 'Home':
        event.preventDefault();
        this.scrollRolesTo(0);
        return;
      case 'End':
        event.preventDefault();
        this.scrollRolesTo(total - 1 - span);
        return;
    }
  }

  ngOnInit(): void {
    /* The site's own head again, after a page of an event or a person. */
    this.seo.set({ path: '' });
    this.teaserTimer = setInterval(() => {
      if (document.hidden || this.teaserHovered()) return;
      this.teaserIndex.update((i) => i + 1);
    }, TEASER_INTERVAL_MS);
    forkJoin([
      this.dataService.getData<unknown[]>('roles.json'),
      this.dataService.getData<MagnitskyEvent[]>('events.json'),
      this.dataService.getData<PersonEntry[]>('persons.json'),
      this.dataService.getData<Election[]>('elections.json'),
    ]).subscribe(([roles, loadedEvents, persons, elections]) => {
      /* A victim who shares an office-holder's name takes a qualifier first, so
         every name-keyed step below keeps the two apart (services/namesakes.ts). */
      const events = withNamesakesApart(loadedEvents);
      const people = toPersonRoster([], persons);

      const nicknames = nicknameRoster(events);
      const normalised: NormalisedEvent[] = [...events]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .map((item) => ({
          ...item,
          dayLabel: moment(item.date).format('D MMM'),
          categoryTag: eventCategoryTag(item.category),
          personPills: toPersonPills(item.persons ?? [], people, item.date).map((pill) => ({ ...pill, name: shortPersonName(pill.name) })),
          titleParts: titleNicknameParts(item.title, Object.values(nicknamesOf(item, nicknames) ?? {})),
          tooltip: () =>
            eventTooltipHtml(
              item,
              eventPills(victimNamesOf(item), item.persons ?? [], people, item.date, nicknamesOf(item, nicknames)),
              sincePreviousEvent(item, events)
            ),
        }));

      const byYear = new Map<number, NormalisedEvent[]>();
      normalised.forEach((item) => {
        const year = new Date(item.date).getFullYear();
        if (!byYear.has(year)) byYear.set(year, []);
        byYear.get(year)!.push(item);
      });

      this.items.set(
        Array.from(byYear.entries())
          .sort(([a], [b]) => b - a)
          .map(([year, events]) => ({ year, events }))
      );
      this.itemsCount.set(normalised.length);

      adjustImpreciseOverlaps(roles);
      /* Each Народно събрание bar gets the election that returned it, for the
         tooltip and the card. */
      attachElections(roles, elections ?? []);
      const groups = roles as RoleGroup[];
      /* Row order is the array's order from here on, so the array is arranged
         once at load: the reader's stored permutation if there is a usable one,
         the canonical default otherwise. */
      const order = reconcileOrder(groups, readStoredOrder());
      this.roleOrder.set(order);
      this.roles = applyOrder(groups, order);
      this.personRoster.set(collectPersonRoster(groups, events));
      this.people.set(people);
      this.pinnedEvents.set(events);
      this.eventLines = buildEventLines(events, people);

      /* Set before the chart is built, so it holds them from the first frame.
         Not `rememberSearch`ed: a link's picks are not the reader's own. */
      const query = this.route.snapshot.queryParamMap;
      const personsParam = query.get(PERSONS_PARAM);
      this.pendingPicks = readPersonsParam(
        personsParam,
        this.personRoster().map((entry) => entry.name)
      );
      this.pickedPersons.set(new Set(this.pendingPicks));

      /* Before the chart too, and not stored: like the picks, a link's sliders
         are not the reader's own until they move one. */
      const dimParam = query.get(DIM_PARAM);
      const lineParam = query.get(LINE_PARAM);
      this.dimOpacities.set(readOpacityParam(dimParam, this.dimOpacities()));
      this.lineOpacities.set(readOpacityParam(lineParam, this.lineOpacities()));

      this.initRoleFilter(this.roles);

      this.loadChart();

      this.pendingSelection = this.urlSelection = readUrlSelection(query);
      /* A name the dataset no longer holds leaves the link, as a dead selection
         does; a slider off its scale is corrected, and the reader's own sliders
         join a link that came without them. */
      const staleUrl =
        writePersonsParam(this.pendingPicks) !== personsParam ||
        writeOpacityParam(this.dimOpacities(), DIM_OPACITY_DEFAULTS) !== dimParam ||
        writeOpacityParam(this.lineOpacities(), LINE_OPACITY_DEFAULTS) !== lineParam;
      if (staleUrl) this.writeUrl();
      this.restorePendingUrl();
    });
  }

  /* Ordered through the same `groupsByTag` the chart uses, so the panel lists
     institutions in the row order of the roles grid and under the same
     taxonomy headers. */
  private rebuildRoleSections(roles: RoleGroup[]): void {
    const { groups: sorted, tagAt } = groupsByTag(roles as any[]);

    const sections: RoleSection[] = [];
    const descriptors: RoleDescriptor[] = [];
    sorted.forEach((group: any, index: number) => {
      const header = tagAt.get(index);
      const key = header ?? sectionKeyOf(group);
      if (!sections.length || sections[sections.length - 1].key !== key) {
        sections.push({ key, tag: header ?? null, roles: [] });
      }
      const descriptor: RoleDescriptor = {
        name: group.name,
        description: group.description ?? group.name,
      };
      sections[sections.length - 1].roles.push(descriptor);
      descriptors.push(descriptor);
    });

    this.roleSections.set(sections);
    this.availableRoles.set(descriptors);
  }

  private initRoleFilter(roles: RoleGroup[]): void {
    this.rebuildRoleSections(roles);
    this.selectedRoles.set(restoreRoleSelection(this.availableRoles()));
    /* Same invariant as rolesPanelDismissable: with nothing selected the row
       labels are gone, so the panel has to be showing to stay reachable. */
    if (!this.selectedRoles().size) this.openRolesPanel(null);
  }

  /* The panel's ✕. An event's card takes its selection with it, as a click
     on the empty chart would (`onCloseDetails`) — the line lets go and glows
     as it fades back (`flashLine`). A bar's card goes alone: the bar stays lit
     on the chart, and in the URL, as a chronicle focus leaves it, until a
     click on the empty chart or a second click on the bar clears it. */
  closeCard(): void {
    if (!this.content()) return;
    if (this.selectedMarkLineName()) {
      this.onCloseDetails();
      return;
    }
    this.content.set(null);
  }

  onCloseDetails(): void {
    this.clearSelection();
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
  }

  /* The selection's state and its card, without the repaint: a caller that
     goes on to change more sends one update for all of it. */
  private clearSelection(): void {
    this.writeUrlSelection(null);
    this.content.set(null);
    this.selectedSeriesId.set(null);
    this.selectedDataIndex.set(null);
    this.selectedMarkLineName.set(null);
    this.relatedAnchor.set(null);
    this.relatedTenures.set([]);
  }

  navigateEvent(delta: -1 | 1): void {
    if (!this.chartInstance) return;
    const currentName = this.selectedMarkLineName();
    if (!currentName) return;

    /* With more than one event lit — the selected one counts — the arrows walk
       the lit ones only: the selection's victims' events, a pick's, the
       search's. With the selected event lit alone, they walk every line. */
    const lit = this.litEventNames();
    const onChart = this.getMarkLineInput();
    const litOnChart = onChart.filter((e) => e.name === currentName || lit.has(e.name));
    const walkLit = litOnChart.length > 1;
    if (walkLit && this.selectedVictims().size) {
      this.relatedAnchor.set({ titles: new Set([currentName, ...this.relatedEventNames()]), victims: this.selectedVictims() });
    }
    const events = [...(walkLit ? litOnChart : onChart)].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    if (events.length < 2) return;

    const currentIdx = events.findIndex((e) => e.name === currentName);
    if (currentIdx === -1) return;

    const nextIdx = (currentIdx + delta + events.length) % events.length;
    const next = events[nextIdx];

    this.selectedMarkLineName.set(next.name);
    this.writeUrlSelection(this.eventSelection(next.name, next.date));
    this.openEventCard(next);
    this.commit({ lines: this.linesPaint(), zoom: this.centerZoomOnDate(next.date) });
  }

  private centerZoomOnDate(dateStr: string | undefined, always = false): XZoom | null {
    if (!dateStr) return null;
    const ts = new Date(dateStr).getTime();
    return this.centerZoomOnRange(ts, ts, always);
  }

  /* The x window centred on [fromTs, toTs], keeping the window's width, for
     the caller's commit — or null when nothing has to move: any overlap counts
     as in view, so the reader's framing is never adjusted while part of the
     bar already shows, unless `always` (see focusSelection). */
  private centerZoomOnRange(fromTs: number, toTs: number, always = false): XZoom | null {
    if (!this.axisRange || !Number.isFinite(fromTs) || !Number.isFinite(toTs)) return null;
    const { minTs, maxTs } = this.axisRange;
    const { start: curStart, end: curEnd } = this.currentXZoom();

    const pct = (ts: number) => ((ts - minTs) / (maxTs - minTs)) * 100;
    const lowPct = pct(Math.min(fromTs, toTs));
    const highPct = pct(Math.max(fromTs, toTs));
    if (!always && highPct >= curStart && lowPct <= curEnd) return null;

    const width = Math.max(0.5, curEnd - curStart);
    const centerPct = (lowPct + highPct) / 2;
    let start = centerPct - width / 2;
    let end = centerPct + width / 2;
    if (start < 0) {
      end -= start;
      start = 0;
    }
    if (end > 100) {
      start -= end - 100;
      end = 100;
    }
    start = Math.max(0, start);
    end = Math.min(100, end);

    return { start, end };
  }

  /* The x window set to exactly [fromTs, toTs], clamped to the axis — the
     zoom a chronicle click lands on. */
  private zoomXAxisTo(fromTs: number, toTs: number): XZoom | null {
    if (!this.axisRange || !Number.isFinite(fromTs) || !Number.isFinite(toTs)) return null;
    const { minTs, maxTs } = this.axisRange;
    const pct = (ts: number) => Math.max(0, Math.min(100, ((ts - minTs) / (maxTs - minTs)) * 100));
    return { start: pct(Math.min(fromTs, toTs)), end: pct(Math.max(fromTs, toTs)) };
  }

  /* The x window as the chart holds it, read back when a move needs it — a
     deep clone of the option, but one per click rather than one per wheel
     tick, and never out of step with the chart. */
  private currentXZoom(): XZoom {
    const option: any = this.chartInstance?.getOption();
    const dz = option?.dataZoom?.find((d: any) => d?.id === XAXIS_ZOOM_ID) ?? option?.dataZoom?.[0];
    return { start: dz?.start ?? DEFAULT_X_ZOOM.start, end: dz?.end ?? DEFAULT_X_ZOOM.end };
  }

  /* The time axis's full range, which the zoom percentages are measured against. */
  private xAxisExtent(option: any): { minTs: number; maxTs: number } | null {
    const xAxis = option?.xAxis?.[0];
    const minTs = new Date(xAxis?.min ?? this.axisStart()).getTime();
    const maxTs = new Date(xAxis?.max ?? Date.now()).getTime();
    return maxTs > minTs ? { minTs, maxTs } : null;
  }

  /* Whether switching events off has taken the selected event off the chart.
     Left behind, the selection would keep a detail panel open on a line that
     is no longer drawn, and hand the prev/next arrows a starting point
     `navigateEvent` cannot find — so the callers clear it. */
  private selectionOffChart(): boolean {
    const selected = this.selectedMarkLineName();
    if (!selected) return false;
    /* Judged by the switches alone: the selected event is one of its own
       victims' events, so switching its category off would never take it. */
    const shown = this.eventShownBySwitches();
    return !this.eventLines.some((line) => line.input.name === selected && shown(line.event));
  }

  private toggleInSet<T>(sig: WritableSignal<ReadonlySet<T>>, value: T): void {
    sig.update((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  /* One category of events, on or off — its lines and its chronicle rows.
     Switching off can take the open card's line with it, so it ends on
     `dropSelectionOffChart`. */
  toggleEventCategory(key: EventCategory): void {
    this.toggleInSet(this.hiddenCategories, key);
    storeHidden(HIDDEN_CATEGORIES_STORAGE_KEY, this.hiddenCategories());
    this.refreshMarkLines();
    if (this.selectionOffChart()) this.clearSelection();
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
  }

  /* The thumb moves whichever of the two values is in force — the reader sets
     the resting chart with nothing lit, and the fallback with something lit.
     There is no second control and no second label for it: the state the chart
     is already in is what says which one is being set.
     Every `input` event of the drag restyles the dimmed bars in place
     (`paintDimOpacity`, a 4 ms repaint); the data behind the chart, which a
     zoom or a resize would redraw from, follows once, on `change`. */
  setDimOpacity(event: Event): void {
    const raw = Number((event.target as HTMLInputElement).value);
    const clamped = clampDimOpacity(Number.isFinite(raw) ? raw : this.dimOpacity());
    const half = this.selectionLit() ? 'selected' : 'idle';
    this.dimOpacities.update((current) => ({ ...current, [half]: clamped }));
    storeOpacities(DIM_OPACITY_STORAGE_KEY, this.dimOpacities());
    if (this.chartInstance) paintDimOpacity(this.chartInstance, clamped / 100);
  }

  /* The thumb released: the one `setOption` of the drag. `commit` sends the
     bars only if the value moved. */
  commitDimOpacity(): void {
    this.commit({ gantt: this.ganttPaint() });
    this.writeUrl();
  }

  /* The lines' thumb, by the same rule: the resting lines restyled in place
     on every `input`, the lit ones left alone, the data committed on
     `change`. */
  setLineOpacity(event: Event): void {
    const raw = Number((event.target as HTMLInputElement).value);
    const clamped = clampDimOpacity(Number.isFinite(raw) ? raw : this.lineOpacity());
    const half = this.selectionLit() ? 'selected' : 'idle';
    this.lineOpacities.update((current) => ({ ...current, [half]: clamped }));
    storeOpacities(LINE_OPACITY_STORAGE_KEY, this.lineOpacities());
    if (this.chartInstance) paintLineOpacity(this.chartInstance, clamped / 100, emphasisedLineNames(this.selectedMarkLineName(), this.litEventNames()));
  }

  commitLineOpacity(): void {
    this.commit({ lines: this.linesPaint() });
    this.writeUrl();
  }

  /* The chronicle entries, on or off — like a category switch, it can take
     the open card's line with it. */
  toggleChronicles(): void {
    this.hideChronicles.update((hide) => !hide);
    storeHideChronicles(this.hideChronicles());
    this.refreshMarkLines();
    if (this.selectionOffChart()) this.clearSelection();
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
  }

  /* Colour lives in the series data, so the switch is a rebuild — the same
     one a role filter change takes, zoom and selection kept. */
  toggleMonoRoles(): void {
    this.monoRoles.update((mono) => !mono);
    storeMonoRoles(this.monoRoles());
    this.reloadChartPreservingZoom();
  }

  /* The bars as the state wants them: the click highlight while a bar is
     selected — with the search's people kept lit through it, so a bar selected
     while someone is picked, or a pick made while a bar is selected, shows
     both — and the search's dimming otherwise. Both read the dim track's
     value for the state the chart is in. */
  private ganttPaint(): GanttSeriesData[] {
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    const dim = this.dimOpacity() / 100;
    return seriesId && dataIndex !== null
      ? highlightGanttSeries(this.ganttSeries, seriesId, dataIndex, dim, this.pickedPersons())
      : dimGanttSeries(this.ganttSeries, this.pickedPersons(), dim);
  }

  /* The one `setOption` an interaction sends: the gantt series whose data
     changed (`===` against what the chart holds), the event lines and their
     rims, and the x window — whichever of them the caller worked out. */
  private commit(parts: { gantt?: GanttSeriesData[]; lines?: EventLinePaint | null; zoom?: XZoom | null }): void {
    if (!this.chartInstance) return;
    const series: any[] = [];
    if (parts.gantt) {
      parts.gantt.forEach((next, i) => {
        if (next.data !== this.ganttSeries[i]?.data) series.push({ id: next.id, data: next.data });
      });
      this.ganttSeries = parts.gantt;
    }
    if (parts.lines) {
      series.push({ id: EVENT_LINE_SERIES_ID, markLine: { data: parts.lines.lines } });
      series.push({ id: markLineHaloId(EVENT_LINE_SERIES_ID), markLine: { data: parts.lines.rims } });
    }
    const option: any = {};
    if (series.length) option.series = series;
    if (parts.zoom) {
      option.dataZoom = [{ id: XAXIS_ZOOM_ID, start: parts.zoom.start, end: parts.zoom.end }];
    }
    if (!option.series && !option.dataZoom) return;
    if (parts.lines) this.settleClosedFlash();
    this.chartInstance.setOption(option);
    /* Every commit, not just the ones that repaint the lines: the first one
       after a link's picks land carries only the zoom, and the loop is a
       fraction of a millisecond beside the setOption. */
    this.syncLineHoverability();
    this.startPendingFlash();
  }

  /* While picked people have lines lit, only the lit lines — theirs, the
     selected one and the search hits — answer the pointer; the faded rest
     let it through to the bars. With no pick lighting a line, every line
     answers, so an open card alone never stops the reader from moving on to
     another line. */
  private syncLineHoverability(): void {
    if (!this.chartInstance) return;
    const hoverable = this.pickedEventNames().size ? emphasisedLineNames(this.selectedMarkLineName(), this.litEventNames()) : null;
    setLineHoverable(this.chartInstance, hoverable);
  }

  setPersonQuery(event: Event): void {
    this.personQuery.set((event.target as HTMLInputElement).value);
    this.searchOpen.set(true);
    this.activeSuggestion.set(-1);
    this.refreshPersonHighlight();
  }

  clearPersonQuery(): void {
    if (!this.personQuery()) return;
    this.personQuery.set('');
    this.activeSuggestion.set(-1);
    this.refreshPersonHighlight();
  }

  openPersonSearch(): void {
    this.searchOpen.set(true);
  }

  /* The field is one control, so a press on its padding — between the tokens,
     after the text — lands in the text, the way a press on a plain input's
     edge does. On pointerdown rather than click, so focus never leaves the
     text in between (a click would blur it first and close the list). Its
     buttons keep their own presses. */
  focusPersonSearch(event: PointerEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) return;
    /* A press on the text itself is the browser's, to place the caret; the
       list opens all the same, since a pick closes it while focus stays here. */
    if (target?.closest('input')) {
      this.openPersonSearch();
      return;
    }
    event.preventDefault();
    this.personSearchInputRef?.nativeElement.focus();
    /* Focusing an already focused input fires nothing, so the list is opened
       here as well: a press on the field means a search. */
    this.openPersonSearch();
  }

  closePersonSearch(): void {
    this.searchOpen.set(false);
    this.activeSuggestion.set(-1);
  }

  /* A press on a suggestion, or Enter on the active one: the pick is made (or
     taken back) and the list closes, so the chart it lit is in view. A press
     on the field reopens it for another name — as does, after Enter, with
     focus still in the text, the next keystroke. */
  pickSuggestion(name: string): void {
    this.togglePickedPerson(name);
    this.closePersonSearch();
  }

  /* A press on the teaser: its person joins the picks. */
  pickTeaser(): void {
    const teaser = this.teaser();
    if (teaser) this.pickPersonFromCard(teaser.name);
  }

  /* Picking is a toggle so the list doubles as the way back out, and it clears
     the query: the pick is now held in `pickedPersons`, and leaving the text
     behind would keep its looser match lit on top of it. */
  togglePickedPerson(name: string, scope: SearchScope = 'victims'): void {
    const litBefore = this.litEventNames();
    this.toggleInSet(this.pickedPersons, name);
    this.personQuery.set('');
    this.activeSuggestion.set(-1);
    const picked = this.pickedPersons().has(name);
    /* Dropping the pick drops the event it was made from: a line selected for
       someone goes with them rather than staying lit on its own. */
    if (!picked && this.selectedEventInvolves([name])) this.clearSelection();
    this.afterPicksChanged(picked ? this.zoomToPersonEvents([name]) : null);
    if (!picked) this.flashUnlitLines(litBefore);
    if (picked) {
      this.rememberSearch(name, scope);
      return;
    }
    /* The column is the pick's: dropping the pick shuts it. */
    if (this.personPanel() === name) this.closePersonPanel();
  }

  /* A pick brings its people's events — the lines it lights — into view, all
     of them, for the caller's commit. Nothing moves while every one already
     shows clear of the window's edges; a group narrower than the window is
     centred in it at the reader's zoom, and a wider one widens the window to
     span it, with a margin so the outermost lines do not sit on the edge.
     Null for people with no events: an office-holder's pick lights bars. */
  private zoomToPersonEvents(names: readonly string[]): XZoom | null {
    if (!this.axisRange) return null;
    const events = this.personRoster()
      .filter((entry) => names.includes(entry.name))
      .flatMap((entry) => entry.events);
    const times = events.map((event) => new Date(event.date).getTime()).filter(Number.isFinite);
    if (!times.length) return null;
    const { minTs, maxTs } = this.axisRange;
    const pct = (ts: number) => ((ts - minTs) / (maxTs - minTs)) * 100;
    const fromTs = Math.min(...times);
    const toTs = Math.max(...times);
    const low = pct(fromTs);
    const high = pct(toTs);
    const { start, end } = this.currentXZoom();
    const width = end - start;
    const margin = width * PICK_ZOOM_MARGIN;
    if (low >= start + margin && high <= end - margin) return null;
    if (high - low <= width - 2 * margin) return this.centerZoomOnRange(fromTs, toTs, true);
    const pad = Math.max((high - low) * PICK_ZOOM_MARGIN, PICK_ZOOM_MIN_PAD_PCT);
    return { start: Math.max(0, low - pad), end: Math.min(100, high + pad) };
  }

  /* Whether the selected event line names any of `names` — as a victim or as
     a tagged office-holder, the two kinds of pill its card draws. */
  private selectedEventInvolves(names: readonly string[]): boolean {
    const selected = this.selectedMarkLineName();
    if (!selected || !names.length) return false;
    const event = this.eventLines.find((line) => line.input.name === selected)?.event;
    if (!event) return false;
    return names.some((name) => event.victims?.some((victim) => victim.name === name) || event.persons?.includes(name));
  }

  /* A person pill on the card was pressed: the person joins the picks, as if
     chosen from the suggestions — but never taken back, since the reader asked
     to see them, not to toggle them. It is remembered among the recents of
     the search that would find them: the header's for a victim, the
     institutions panel's for an office-holder. */
  pickPersonFromCard(name: string): void {
    const entry = this.personRoster().find((candidate) => candidate.name === name);
    if (!entry) return;
    if (this.pickedPersons().has(name)) return;
    this.togglePickedPerson(name, entry.events.length > 0 ? 'victims' : 'roles');
  }

  /* A press on a quote's speaker: they become the only thing lit — whoever
     else was picked lets go, and so does the selected bar or event line —
     and their events come into view. Remembered in their scope's recents, as
     a card pill's pick is. */
  pickOnlyPerson(name: string): void {
    const entry = this.personRoster().find((candidate) => candidate.name === name);
    if (!entry) return;
    const picked = this.pickedPersons();
    const hasSelection = !!this.selectedSeriesId() || !!this.selectedMarkLineName();
    if (picked.size === 1 && picked.has(name) && !hasSelection) return;
    const litBefore = this.litEventNames();
    this.clearSelection();
    this.pickedPersons.set(new Set([name]));
    this.personQuery.set('');
    this.activeSuggestion.set(-1);
    this.afterPicksChanged(this.zoomToPersonEvents([name]));
    this.flashUnlitLines(litBefore);
    this.rememberSearch(name, entry.events.length > 0 ? 'victims' : 'roles');
    if (this.personPanel() && this.personPanel() !== name) this.closePersonPanel();
  }

  /* A pick goes to the head of its scope's recent list; a name already there
     moves up rather than doubling. */
  private rememberSearch(name: string, scope: SearchScope): void {
    const names = [name, ...this.recentSearches()[scope].filter((other) => other !== name)].slice(0, MAX_RECENT_SEARCHES);
    this.setRecentSearches({ ...this.recentSearches(), [scope]: names });
  }

  /* The list's „Изчисти“ by the recent picks: forgets the victims shown (the
     institutions panel keeps its office-holders'). Focus goes back to the
     text, so the list stays open and the next keystroke lands in the query. */
  clearRecentSearches(): void {
    this.setRecentSearches({ ...this.recentSearches(), victims: [] });
    this.activeSuggestion.set(-1);
    this.personSearchInputRef?.nativeElement.focus();
  }

  private setRecentSearches(names: RecentSearches): void {
    this.recentSearches.set(names);
    storeRecentSearches(names);
  }

  /* The header's „Изчисти“ after its tokens: drops the picked victims, and
     leaves the office-holders picked in the institutions panel. */
  clearPickedPersons(): void {
    const names = this.headerPills().map((pill) => pill.name);
    if (!names.length) return;
    if (this.selectedEventInvolves(names)) this.clearSelection();
    const dropped = new Set(names);
    this.pickedPersons.set(new Set([...this.pickedPersons()].filter((name) => !dropped.has(name))));
    this.afterPicksChanged();
    if (dropped.has(this.personPanel() ?? '')) this.closePersonPanel();
  }

  /* A click on the empty chart: every pick lets go — the header's and the
     institutions panel's — with the search text and the selection, in one
     update, and the lines they lit glow as they fade back. Unlike „Изчисти“
     the panels stay as they are, but a person panel opened for one of the
     dropped picks closes with it. Nothing lit, nothing to repaint. */
  private clearHighlights(): void {
    const dropped = this.pickedPersons();
    const hasQuery = !!this.personQuery();
    const hasSelection = !!this.content() || !!this.selectedMarkLineName() || !!this.selectedSeriesId();
    if (!dropped.size && !hasQuery && !hasSelection) return;
    const litBefore = this.litEventNames();
    this.personQuery.set('');
    this.activeSuggestion.set(-1);
    this.pickedPersons.set(new Set());
    this.clearSelection();
    this.afterPicksChanged();
    this.flashUnlitLines(litBefore);
    if (dropped.has(this.personPanel() ?? '')) this.closePersonPanel();
  }

  /* The header's „Изчисти“: back to the bare chart — the search text, the picks
     and the selection gone, every side panel shut — in one update. The
     chart's window stays, and so does the roles filter, whose panel stays
     open while nothing is selected (`rolesPanelDismissable`). */
  clearAll(): void {
    this.personQuery.set('');
    this.activeSuggestion.set(-1);
    this.pickedPersons.set(new Set());
    this.clearSelection();
    this.forgetClosedLine();
    this.closePersonPanel();
    this.closeRolesPanel();
    this.closeChroniclePanel();
    this.afterPicksChanged();
  }

  /* The lit people changed: the bars and the lines are repainted, and with
     them which events a switched-off category still shows (`eventShown`) —
     nothing to rebuild there while every category is on. Unlighting someone
     can take the open card's line off the chart, which clears the selection
     before the one update that draws all of it — the update that also moves
     the window, when a new pick brings its events into view. */
  private afterPicksChanged(zoom: XZoom | null = null): void {
    if (this.eventsFiltered()) {
      this.refreshMarkLines();
      if (this.selectionOffChart()) this.clearSelection();
    }
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom });
    this.writeUrl();
  }

  /* The body of a chip. Opening an office-holder means what clicking their
     bar means — the career lit, the card open, the lane and the time window
     brought into view — so it ends in `selectGanttBar`. Their institutions
     come first: the roles filter can have every row they sat in switched off,
     and then there is no bar to open. Any row missing from the filter is
     switched on through the same commit a panel toggle takes, which stores the
     filter and keeps the reader's zoom. The bar opened is the latest tenure,
     the one most likely already in the window. A name with no bar at all is a
     victim the roles grid never held, and opening them opens the person
     column: their events, in the chronicle's form. */
  focusPickedPerson(name: string): void {
    if (!this.chartInstance) return;
    this.enableRowsOf([name]);
    const bar = latestTenureIn(this.ganttSeries, name);
    if (bar) {
      this.selectGanttBar(bar.seriesId, bar.dataIndex, bar.content);
      return;
    }
    const events = this.personRoster().find((entry) => entry.name === name)?.events ?? [];
    if (events.length) this.openPersonPanel(name);
  }

  /* The person column takes the edge at the width of what it replaces, so the
     chart narrows only when nothing was open — and follows its box on its own
     (`observeSettledSize`), as for every panel. */
  openPersonPanel(name: string): void {
    this.personPanel.set(name);
    this.showOnly('person');
    this.personPanelOpen.set(true);
  }

  closePersonPanel(): void {
    if (!this.personPanelOpen()) return;
    this.personPanelOpen.set(false);
  }

  /* Switches on every roles.json group holding a tenure of any of `persons`
     that the filter has off — through the same commit a panel toggle takes,
     which stores the filter and keeps the reader's zoom. */
  private enableRowsOf(persons: readonly string[]): void {
    const selected = this.selectedRoles();
    const missing = persons.flatMap((person) => groupsOfPerson(this.roles, person)).filter((group) => !selected.has(group));
    if (!missing.length) return;
    this.selectedRoles.set(new Set([...selected, ...missing]));
    this.commitRoleSelection();
  }

  onPersonSearchKeydown(event: KeyboardEvent): void {
    const options = this.suggestions();

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!options.length) return;
      this.searchOpen.set(true);
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const from = this.activeSuggestion();
      /* -1 (nothing active) steps to the first item going down and to the last
         going up, so both arrows enter the list from the end you expect. */
      const next = from === -1 ? (delta === 1 ? 0 : options.length - 1) : (from + delta + options.length) % options.length;
      this.activeSuggestion.set(next);
      return;
    }

    if (event.key === 'Enter') {
      const active = this.activeSuggestion();
      const target = active >= 0 ? options[active] : options.length === 1 ? options[0] : null;
      if (!target) return;
      event.preventDefault();
      this.pickSuggestion(target.name);
      return;
    }

    /* Backspace in the empty text takes back the latest pick, the way it eats
       the last letter — the chips are the field's own content. With text in
       the field it is the browser's. */
    if (event.key === 'Backspace' && !this.personQuery()) {
      const latest = this.headerPills().at(-1);
      if (!latest) return;
      event.preventDefault();
      this.togglePickedPerson(latest.name);
      return;
    }

    if (event.key === 'Escape') {
      /* Kept off the document handler, which would also close the institutions
         panel — one Escape, one dismissal. */
      event.stopPropagation();
      if (this.suggestionsShown()) {
        this.closePersonSearch();
      } else if (this.personQuery()) {
        this.clearPersonQuery();
      }
    }
  }

  /* The dimming reads the picks and the live query; the event lines read the
     query's hits. One update for both. */
  private refreshPersonHighlight(): void {
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint() });
  }

  /* The event lines as the state wants them: the selected one, the ones the
     search lists while the reader types, and the lit people's — and every
     other line at the lines track's value for the state the chart is in
     (`paintEventLineData`). Every path that lights or clears a line goes
     through here, so a search hit or a pick survives a card closing. The
     hover is not a state of the page: ECharts paints it on its own. */
  private linesPaint(): EventLinePaint {
    /* A new selection can bring its victims' events on or take the last
       one's off: the lines are rebuilt for it before they are painted. */
    if (this.selectedVictims() !== this.lineDataVictims) this.refreshMarkLines();
    this.trackClosedLine();
    return paintEventLineData(this.lineData, this.selectedMarkLineName(), this.litEventNames(), this.lineOpacity() / 100);
  }

  /* The just-closed line: when an event closes and no other opens in its
     place, its line glows in its own colour for about two seconds and fades back
     to rest (`flashLine`), so the reader sees where it went. Worked out here
     because every path that changes the selection repaints the lines through
     `linesPaint`, so comparing the selection this paint draws with the one
     the last paint drew catches every way of clearing it — a second click on
     the line, a click on empty chart, the card's ✕ (`closeCard`), a role bar
     opened instead. „Изчисти“ skips the glow (`forgetClosedLine`). */
  private paintedSelection: string | null = null;
  /* The line whose glow waits for the repaint that lands the close, and the
     glows running — one per line, several when a dropped pick unlights its. */
  private pendingFlash: string[] = [];
  private runningFlash: { name: string; flash: FlashHandle }[] = [];

  private trackClosedLine(): void {
    const selection = this.selectedMarkLineName();
    const closed = closedLine(this.paintedSelection, selection);
    this.pendingFlash = closed !== null && !prefersReducedMotion() ? [closed] : [];
    this.paintedSelection = selection;
  }

  /* A pick dropped with its ✕: once the repaint has put them at rest, the
     lines it alone lit glow and fade back, as a closed event's line does, so
     the reader sees where they went. Beside any glow already running — the
     line of an event the drop closed. */
  private flashUnlitLines(before: ReadonlySet<string>): void {
    if (!this.chartInstance || prefersReducedMotion()) return;
    const after = this.litEventNames();
    const selected = this.selectedMarkLineName();
    const names = [...before].filter((name) => !after.has(name) && name !== selected);
    for (const running of this.runningFlash) if (names.includes(running.name)) running.flash.stop();
    this.runningFlash = this.runningFlash.filter((running) => !names.includes(running.name));
    for (const name of names) {
      const flash = flashLine(this.chartInstance, name);
      if (flash) this.runningFlash.push({ name, flash });
    }
  }

  /* Before a repaint of the lines: once an event is open again the glow is
     cut, so the repaint draws the lines for the new selection rather than
     the glow fading to the old rest. Otherwise it runs on through it. */
  private settleClosedFlash(): void {
    if (this.selectedMarkLineName() !== null) this.stopClosedFlash();
  }

  /* After a render — a repaint, a rebuild, a resize: the glow animates the
     element that render drew. A render can also stop a glow already running:
     the side panel a close shuts resizes the chart once it has slid away, and
     that resize cuts the glow. A cut glow is lit again, on the chart as the
     reader will see it. */
  private startPendingFlash(): void {
    if (!this.chartInstance) return;
    const cut = this.runningFlash.filter((running) => running.flash.cut()).map((running) => running.name);
    const names = [...new Set([...this.pendingFlash, ...cut])];
    if (!names.length) return;
    this.pendingFlash = [];
    /* The relit lines' old glows go; the others' run on. */
    for (const running of this.runningFlash) if (names.includes(running.name)) running.flash.stop();
    this.runningFlash = this.runningFlash.filter((running) => !names.includes(running.name));
    for (const name of names) {
      const flash = flashLine(this.chartInstance, name);
      if (flash) this.runningFlash.push({ name, flash });
    }
  }

  /* No glow: for a reset that means to leave the bare chart. */
  private forgetClosedLine(): void {
    this.stopClosedFlash();
    this.paintedSelection = null;
    this.pendingFlash = [];
  }

  private stopClosedFlash(): void {
    for (const running of this.runningFlash) running.flash.stop();
    this.runningFlash = [];
  }

  /* The event lines rebuilt for the categories and picks in force — what the
     next `linesPaint` draws from, and it will draw: with nothing selected the
     halo series' rims would otherwise survive the rebuild of the lines they
     back. */
  private refreshMarkLines(): void {
    this.lineDataVictims = this.selectedVictims();
    this.lineData = buildMarkLineItems(this.getMarkLineInput(), false, 'Публикации');
  }

  /* The events on the chart right now: the prepared lines of every event the
     switches and the picks leave shown, in the data's order. */
  private getMarkLineInput(): EventLineInput[] {
    const shown = this.eventShown();
    return this.eventLines.filter((line) => shown(line.event)).map((line) => line.input);
  }

  private filteredRoles(): unknown[] {
    const selected = this.selectedRoles();
    if (!selected.size) return [];
    return (this.roles as any[]).filter((g) => selected.has(g.name));
  }

  /* @param keepId The selected bar's id, when a selection is carried across
   *   the rebuild: the slider moves only as far as it must to keep that bar in
   *   view, and otherwise stays where the reader left it. */
  private buildChartConfig(zoom: XZoom, keepId: string | null = null): any {
    const markLines = this.getMarkLineInput();
    const roles = this.filteredRoles();
    const rolesCategories = buildGanttCategories(roles);
    this.rolesLaneCount.set(rolesCategories.labels.length);
    const series = buildSeries(
      [{ data: roles, index: 0, id: ROLES_SERIES_ID, z: 10, people: this.people(), mono: this.monoRoles() }],
      [{ id: 'Публикации', items: markLines, axisIndex: 0 }]
    );
    const kept: GanttItem | undefined = keepId
      ? series.find((s: any) => s.id === ROLES_SERIES_ID)?.data.find((item: GanttItem) => item.content.id === keepId)
      : undefined;
    const rolesStart = rolesWindowStart(kept ? kept.value[V.lane] : null, this.rolesScrollStart(), rolesCategories.labels.length);
    this.rolesScrollStart.set(rolesStart);
    const labelTitles = Object.fromEntries(roles.filter((r: any) => r.fullTitle).map((r: any) => [r.name, r.fullTitle]));
    return timeline(series, rolesCategories, this.yearsAhead(), true, zoom.start, zoom.end, rolesStart, this.axisStart(), labelTitles);
  }

  /* How far past today the time axis runs: a year, or far enough to show the
     end of the longest fixed term still running (the striped bars past the now
     line), with a quarter-year to spare. Taken from every office, not just the
     shown ones, so toggling an office never moves the axis end — the zoom is
     kept in percent of the axis, and a moving end would shift the view. */
  private yearsAhead(): number {
    const now = Date.now();
    const yearMs = 365.25 * 24 * 3600 * 1000;
    const lastEnd = (this.roles as any[])
      .flatMap((g) => g.mandate ?? [])
      .map((m: any) => (m.value[1] ? new Date(m.value[1]).getTime() : 0))
      .reduce((a: number, b: number) => Math.max(a, b), now);
    return Math.max(1, (lastEnd - now) / yearMs + 0.25);
  }

  /* Where the time axis begins: a few years before the earliest date in the
     data, so the first bar has room on its left. Taken from every office and
     event, not just the shown ones, for the same reason as `yearsAhead`. */
  private axisStart(): string {
    const years = (this.roles as any[])
      .flatMap((g) => [...(g.items ?? []), ...(g.mandate ?? [])])
      .map((item: any) => item?.value?.[0])
      .concat(this.pinnedEvents().map((event) => event.date))
      .filter((day): day is string => typeof day === 'string')
      .map((day) => Number(day.slice(0, 4)))
      .filter(Number.isFinite);
    const earliest = years.length ? Math.min(...years) : Number(OPENING_FROM.slice(0, 4));
    return `${earliest - AXIS_START_MARGIN_YEARS}-01-01`;
  }

  toggleRole(name: string): void {
    this.toggleInSet(this.selectedRoles, name);
    this.commitRoleSelection();
  }

  private commitRoleSelection(): void {
    storeRoles(this.selectedRoles());
    this.reloadChartPreservingZoom();
  }

  onRoleDrop(sectionKey: string, event: CdkDragDrop<unknown>): void {
    this.commitRoleOrder(moveRole(this.roleOrder(), sectionKey, event.previousIndex, event.currentIndex));
  }

  onSectionDrop(event: CdkDragDrop<unknown>): void {
    this.commitRoleOrder(moveSection(this.roleOrder(), event.previousIndex, event.currentIndex));
  }

  /* The single path every reorder takes. The array is re-sorted rather than
     mutated in place so `applyOrder` stays the only thing that knows how an
     order becomes row positions. */
  private commitRoleOrder(next: RoleOrder): void {
    if (next === this.roleOrder()) return; // a no-op move (dropped where it started)
    this.roleOrder.set(next);
    storeOrder(next);
    this.roles = applyOrder(this.roles, next);
    this.rebuildRoleSections(this.roles);
    this.reloadChartPreservingZoom();
  }

  /* A click on a roles y-axis label. `raw` is the category string as authored
     by buildGanttCategories, so it still carries the sentinels: `\0` marks an
     extra lane of the row above (same institution), TAG_HEADER_PREFIX marks a
     taxonomy header, which belongs to no single institution. */
  private onRoleLabelClick(raw: unknown): void {
    if (typeof raw !== 'string' || !raw) return;
    if (raw.startsWith(TAG_HEADER_PREFIX)) {
      this.openRolesPanel(null);
      return;
    }
    const name = raw.startsWith('\0') ? raw.slice(1) : raw;
    this.openRolesPanel(name);
  }

  private openRolesPanel(focus: string | null): void {
    this.focusedRole.set(focus);
    this.rolesPanelOpen.set(true);
    if (focus) setTimeout(() => this.scrollFocusedRoleIntoView());
  }

  private scrollFocusedRoleIntoView(): void {
    const name = this.focusedRole();
    const list = this.rolesPanelListRef?.nativeElement;
    if (!name || !list) return;
    const row = list.querySelector<HTMLElement>(`[data-role="${CSS.escape(name)}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }

  setRolesPersonQuery(event: Event): void {
    this.rolesPersonQuery.set((event.target as HTMLInputElement).value);
    this.rolesPersonOpen.set(true);
    this.rolesPersonActive.set(-1);
  }

  /* On focus, and on a press on the field — focusing a field that already
     has focus fires nothing, and after a pick it still has it. */
  openRolesPersonSearch(): void {
    this.rolesPersonOpen.set(true);
  }

  /* A press in the list holds focus here (the list's mousedown is held back),
     so a blur is focus going elsewhere: the list shuts and the institutions
     are back. Focus reaching one of its rows some other way keeps it. */
  onRolesPersonBlur(event: FocusEvent): void {
    const next = event.relatedTarget as HTMLElement | null;
    if (next?.closest('.roles-person-results')) return;
    this.rolesPersonOpen.set(false);
    this.rolesPersonActive.set(-1);
  }

  /* „Изчисти“ by the recents: forgets the office-holders' list (the header
     keeps its victims'), and focus goes back to the field. */
  clearRolesRecentSearches(): void {
    this.setRecentSearches({ ...this.recentSearches(), roles: [] });
    this.rolesPersonActive.set(-1);
    this.rolesPersonInputRef?.nativeElement.focus();
  }

  clearRolesPersonQuery(): void {
    this.rolesPersonQuery.set('');
    this.rolesPersonActive.set(-1);
  }

  /* The pick is the header's — same toggle, same lit bars, remembered among
     the office-holders' recents — and the text goes, so the institutions list
     is back under it. */
  pickRolesPerson(name: string): void {
    this.togglePickedPerson(name, 'roles');
    this.clearRolesPersonQuery();
    this.rolesPersonOpen.set(false);
  }

  onRolesPersonKeydown(event: KeyboardEvent): void {
    /* A pick shuts the list with focus still in the field: an arrow opens it
       again, as in the header. */
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') this.rolesPersonOpen.set(true);
    const options = this.rolesPersonSuggestions();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!options.length) return;
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const from = this.rolesPersonActive();
      const next = from === -1 ? (delta === 1 ? 0 : options.length - 1) : (from + delta + options.length) % options.length;
      this.rolesPersonActive.set(next);
      document.getElementById('roles-person-option-' + next)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter') {
      const active = this.rolesPersonActive();
      const target = active >= 0 ? options[active] : options.length === 1 ? options[0] : null;
      if (!target) return;
      event.preventDefault();
      this.pickRolesPerson(target.name);
      return;
    }
    if (event.key === 'Escape' && this.rolesPersonListShown()) {
      /* The text, or the list, go first; the next Escape closes the panel. */
      event.stopPropagation();
      if (this.rolesPersonQuery()) this.clearRolesPersonQuery();
      else this.rolesPersonOpen.set(false);
    }
  }

  closeRolesPanel(): void {
    if (!this.rolesPanelOpen() || !this.rolesPanelDismissable()) return;
    this.rolesPanelOpen.set(false);
    this.focusedRole.set(null);
  }

  /* The chronicle column sits in flow beside the chart, so either move
     changes the canvas width; the chart resizes once the slide has settled
     (`observeSettledSize`), as for the side panels. */
  toggleChroniclePanel(): void {
    this.setChroniclePanel(!this.chroniclePanelOpen());
  }

  closeChroniclePanel(): void {
    this.setChroniclePanel(false);
  }

  /* The card's way to the list: the chronicle takes its place, with the row of
     the card's event in view. The event stays selected. */
  showChronicle(): void {
    this.setChroniclePanel(true);
    setTimeout(() => this.centreSelectedChronicleRow());
  }

  /* By hand, not `scrollIntoView`: that scrolls sideways too, and the panel,
     overflow hidden and mid-slide, would stay a pixel off. */
  private centreSelectedChronicleRow(): void {
    const list = document.querySelector('.chronicle-panel-body');
    const row = list?.querySelector('.chronicle-row.is-selected')?.getBoundingClientRect();
    if (!list || !row) return;
    list.scrollTop += row.top - list.getBoundingClientRect().top - (list.clientHeight - row.height) / 2;
  }

  private setChroniclePanel(open: boolean): void {
    if (this.chroniclePanelOpen() === open) return;
    if (open) this.showOnly('chronicle');
    this.chroniclePanelOpen.set(open);
    storeChroniclePanel(open);
  }

  /* One Escape, one dismissal: the person column first, then the roles filter. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.personPanelOpen()) {
      this.closePersonPanel();
      return;
    }
    this.closeRolesPanel();
  }

  /* Dismiss the popups on any click that lands outside their control. Blur
     would fire before a suggestion's own click could register; a document
     listener sidesteps that ordering entirely. */
  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    const target = event.target as HTMLElement | null;
    if (this.searchOpen() && !target?.closest('.person-search')) this.closePersonSearch();
  }

  /* Rebuilds the chart for a changed filter, order or colouring, keeping the
     reader's x window, the slider's place and the selection: the roles grid's
     indices shift with its rows, so the selected bar is found again by its id
     (`applyConfig`), and only a bar whose row is gone loses its card. */
  private reloadChartPreservingZoom(): void {
    const keepId = this.selectedBarId();
    this.applyConfig(this.buildChartConfig(this.currentXZoom(), keepId), keepId);
  }

  /* The selected bar's identity, which survives a rebuild where its index does not. */
  private selectedBarId(): string | null {
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    if (!seriesId || dataIndex === null) return null;
    return this.ganttSeries.find((s) => s.id === seriesId)?.data[dataIndex]?.content.id ?? null;
  }

  /* The chart opens on the recent decades, `OPENING_FROM` to the axis end —
     worked out from the dates, so the window stays put as the axis end moves
     on with the years and its start with the data. */
  loadChart(): void {
    const config = this.buildChartConfig(DEFAULT_X_ZOOM);
    const extent = this.xAxisExtent(config);
    const dz = config.dataZoom?.find((d: any) => d?.id === XAXIS_ZOOM_ID);
    if (extent && dz) {
      dz.start = Math.max(0, Math.min(100, ((new Date(OPENING_FROM).getTime() - extent.minTs) / (extent.maxTs - extent.minTs)) * 100));
      dz.end = 100;
    }
    this.applyConfig(config);
  }

  /* A fresh config, with everything the state asks for baked in before it is
     applied — the dimming, a selected bar's highlight, the lit lines — so the
     chart holds it from the first frame, in one render. Baked rather than
     painted afterwards because the config is published twice when the chart
     is created: by the `[options]` binding, and again when ngx-echarts
     re-applies it (notMerge) on the next change detection, which would wipe a
     sparse update made in between. Once the instance exists it is updated
     directly and the signal is left alone. */
  private applyConfig(config: any, keepId: string | null = null): void {
    this.hoveredAxisLabel = null; // its text element does not survive notMerge
    const series: any[] = config.series ?? [];

    this.ganttSeries = series.filter((s) => s.id?.startsWith('gantt-')).map((s) => ({ id: s.id, data: s.data }));
    /* A selection carried across the rebuild is found again by id — its
       index is whatever the fresh data gave it — and cleared when its row is
       gone. */
    const selectedSeriesId = this.selectedSeriesId();
    if (selectedSeriesId && this.selectedDataIndex() !== null) {
      const index =
        keepId === null ? -1 : (this.ganttSeries.find((s) => s.id === selectedSeriesId)?.data.findIndex((item) => item.content.id === keepId) ?? -1);
      if (index === -1) this.clearSelection();
      else this.selectedDataIndex.set(index);
    }
    this.ganttSeries = this.ganttPaint();
    for (const painted of this.ganttSeries) series.find((s) => s.id === painted.id).data = painted.data;

    const line = series.find((s) => s.id === EVENT_LINE_SERIES_ID);
    const halo = series.find((s) => s.id === markLineHaloId(EVENT_LINE_SERIES_ID));
    this.lineData = line?.markLine?.data ?? [];
    const lines = this.linesPaint();
    if (line && halo) {
      line.markLine.data = lines.lines;
      halo.markLine.data = lines.rims;
    }

    this.axisRange = this.xAxisExtent(config);

    if (!this.chartInstance) this.chart.set(config);
    else {
      this.settleClosedFlash();
      this.chartInstance.setOption(config, { notMerge: true });
      this.syncLineHoverability();
      this.startPendingFlash();
    }

    /* The roles grid can be filtered by the panel this rebuild came from, which
       shifts its data indices — the related-roles list has to be recomputed
       against the fresh data, not carried over from before the rebuild. */
    const seriesId = this.selectedSeriesId();
    const dataIndex = this.selectedDataIndex();
    if (seriesId && dataIndex !== null) this.relatedTenures.set(relatedTenuresIn(this.ganttSeries, seriesId, dataIndex));
  }

  private writeUrlSelection(selection: UrlSelection | null): void {
    this.urlSelection = selection;
    this.writeUrl();
  }

  /* `replaceUrl` because a click is a reading move, not a navigation: the back
     button should leave the page, not walk back through every card that was
     opened on the way. Merging keeps any unrelated param a future feature adds;
     the ones that are ours are always written, as nulls when nothing is open,
     so a closed card cannot leave a stale link behind — and always all of them:
     a merge starts from the URL as it stood before any navigation still under
     way, so a write of the picks alone would bring back a selection cleared in
     the same tick. */
  private writeUrl(): void {
    const selection = this.urlSelection;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        [SEL_PARAM_TYPE]: selection?.type ?? null,
        [SEL_PARAM_DATE]: selection?.date ?? null,
        [SEL_PARAM_NAME]: selection?.name ?? null,
        [PERSONS_PARAM]: writePersonsParam(this.pickedPersons()),
        [DIM_PARAM]: writeOpacityParam(this.dimOpacities(), DIM_OPACITY_DEFAULTS),
        [LINE_PARAM]: writeOpacityParam(this.lineOpacities(), LINE_OPACITY_DEFAULTS),
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private eventSelection(name: string, date: unknown): UrlSelection | null {
    if (typeof date !== 'string' || !date) return null;
    return { type: SEL_TYPE_EVENT, date, name: latinSlug(name) };
  }

  /* Runs from both ends of the load — the data subscription and chartInit,
     which race — and does nothing until both have landed. */
  private restorePendingUrl(): void {
    if (!this.chartInstance) return;
    const picks = this.pendingPicks;
    this.pendingPicks = [];
    if (picks.length) this.commit({ zoom: this.zoomToPersonEvents(picks) });
    /* The selection second: its card's line is the one the link is about. */
    const target = this.pendingSelection;
    if (!target) return;
    this.pendingSelection = null;
    const restored = target.type === SEL_TYPE_ROLE ? this.restoreBarSelection(target) : this.restoreEventSelection(target);
    /* A link to a row or an event the dataset no longer holds: drop the params
       rather than leave a URL claiming a selection the page cannot show. */
    if (!restored) this.writeUrlSelection(null);
  }

  private restoreBarSelection(target: UrlSelection): boolean {
    const seriesId = ROLES_SERIES_ID;
    const data = this.ganttSeries.find((s) => s.id === seriesId)?.data ?? [];
    const wanted = nameKey(target.name!);
    const index = data.findIndex((bar) => bar.content.group && nameKey(bar.content.group) === wanted && isoDay(bar.content.from) === target.date);
    if (index === -1) return false;
    /* selectGanttBar focuses the bar itself — x window and roles slider both. */
    this.selectGanttBar(seriesId, index, data[index].content);
    return true;
  }

  /* The title picks between events sharing the day; a link without one, or
     with a title since renamed, falls back to the first event of that day. */
  private restoreEventSelection(target: UrlSelection): boolean {
    const sameDay = this.pinnedEvents().filter((item) => item.date === target.date);
    const wanted = target.name ? nameKey(target.name) : null;
    const found = (wanted && sameDay.find((item) => nameKey(item.title) === wanted)) || sameDay[0];
    if (!found) return false;
    return this.selectEvent(found);
  }

  /* A searched event was picked, or a person's latest event: the event is
     selected the way a click on its line selects it — card open, line lit.
     Then the time axis zooms in on the day, a year each way, so the reader
     lands on the event rather than on a window it happens to fall in. A
     chronicle row does the same without the card (`focusChronicleEvent`). */
  selectChronicleEvent(event: MagnitskyEvent, openCard = true): void {
    if (!this.chartInstance || !this.selectEvent(event, openCard, 'year')) return;
    this.writeUrlSelection(this.eventSelection(event.title, event.date));
  }

  /* A chronicle row was clicked: its line is lit and the day zoomed in on,
     but the card stays shut — it would take the chronicle's place, and the
     reader is going down the list. The headline's hover shows what the card would lead
     with; a click on the line itself opens it. The row's button is the date,
     stretched over the whole row, headline included. */
  focusChronicleEvent(event: MagnitskyEvent): void {
    this.selectChronicleEvent(event, false);
  }

  /* A row's „Детайли“: the card a click on its line would open. Another row's
     event is selected on the way, as a search pick is; on the selected row the
     line is lit already, so the window stays where the reader left it. */
  openChronicleCard(event: MagnitskyEvent): void {
    if (this.selectedMarkLineName() !== event.title) {
      this.selectChronicleEvent(event);
      return;
    }
    const item = this.lineInputOf(event);
    if (item) this.openEventCard(item);
  }

  private lineInputOf(event: MagnitskyEvent): EventLineInput | undefined {
    return this.getMarkLineInput().find((entry) => entry.name === event.title && entry.date === event.date);
  }

  /* Built through the same helper the chart uses, so the card is the one a
     click on the line would have opened, down to the portrait pills. */
  private openEventCard(item: EventLineInput): void {
    this.openContent(buildMarkLineItems([item], false, 'Публикации')[0].content);
  }

  /* Selects an event's line: turns its category back on if the switch has it
     off, lights it, opens the card unless told not to, and brings the day into
     view — centred in the window as it is (a restored link), or with the
     window set to a year each way (a chronicle click, `'year'`). Shared by a
     restored link, a search pick and a chronicle click. */
  private selectEvent(found: MagnitskyEvent, openCard = true, window: 'center' | 'year' = 'center'): boolean {
    /* A shared link can point at an event whose category the reader has
       switched off, and it should land on its line rather than do nothing.
       Turning the category back on is the state the link implies — unless a
       lit victim already keeps it on the chart. */
    if (found.category && !this.eventShown()(found)) {
      this.toggleInSet(this.hiddenCategories, found.category);
      storeHidden(HIDDEN_CATEGORIES_STORAGE_KEY, this.hiddenCategories());
      this.refreshMarkLines();
    }
    if (this.hideChronicles() && CHRONICLE_EVENT_STYLES.has(found.style) && !this.eventShown()(found)) {
      this.hideChronicles.set(false);
      storeHideChronicles(false);
      this.refreshMarkLines();
    }

    const item = this.lineInputOf(found);
    if (!item) {
      this.commit({ lines: this.linesPaint() });
      return false;
    }

    this.selectedMarkLineName.set(found.title);
    this.selectedSeriesId.set(null);
    this.selectedDataIndex.set(null);
    this.relatedTenures.set([]);
    const ts = new Date(found.date).getTime();
    const zoom = window === 'year' ? this.zoomXAxisTo(ts - CHRONICLE_ZOOM_HALF_SPAN_MS, ts + CHRONICLE_ZOOM_HALF_SPAN_MS) : this.centerZoomOnRange(ts, ts);
    /* The bars fall back to the lit half of the dim slider, exactly as they do
       when the line itself is clicked — this is the same selection, reached
       from the chronicle or from a link. One update for the bars, the lines
       and the window. */
    this.commit({ gantt: this.ganttPaint(), lines: this.linesPaint(), zoom });
    if (openCard) this.openEventCard(item);
    return true;
  }
}
