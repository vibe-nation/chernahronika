import { Source } from './source';

/* The vocabulary an event may name in its `style` field; what each name draws
   lives in `services/chart/event-style-presets.ts`, whose registry is keyed by this
   union, so a name here without a preset there is a compile error.

   The names describe the appearance, not the event — `alert`, not `sanctions` —
   so tagging an entry stays a typographic decision and never reads as a claim
   about what the entry is. */
export type EventStyleName = 'plain' | 'default' | 'dashed' | 'muted' | 'alert' | 'accent' | 'warning';

/* What kind of event an entry is — the groups the popup switches show or hide.
   Labels and order live in `services/event-categories.ts`. */
export type EventCategory = 'murder' | 'attempt' | 'accident' | 'suicide';

/* How an `accident` (Нещастни случаи) or `suicide` event's death happened, by
   the official version — the „Нещастни случаи“ group lumps several kinds
   together, this tells them apart. A `suicide` event always carries
   „самоубийство“, so its card says „(официална версия)“. Labels live in
   `services/event-categories.ts`. */
export type EventCause = 'самоубийство' | 'здравословни причини' | 'нещастен случай' | 'изчезване' | 'взрив';

/* One person an event happened to. The title spells the same person as
   „Красимир Димитров – Къро“; here the two halves sit apart, so the name can
   be a key and the nickname a word the search answers to. */
export interface Victim {
  /* The full name, the join key for the header search — the same spelling in
     every event of the person, never with the nickname. */
  name: string;
  /* „Къро“, as the title writes it after the dash; absent when the person has
     none. Two people may share one (both Къро) and stay two names. */
  nickname?: string;
  /* „бизнесмен“: set only on a victim who shares an office-holder's name and
     whose middle name no source gives — the 2003 businessman Николай Тодоров,
     not the historian who chaired the Grand National Assembly. On load
     (`withNamesakesApart`) it joins the name as „Николай Тодоров
     (бизнесмен)“, so the two get separate search entries, pages and
     portraits. A middle name, when one is known, is the better fix. */
  namesake?: string;
}

export interface MagnitskyEvent {
  title: string;
  /* Who the person in the title was — „Главен редактор на Frognews“ —
     printed under the title in the chart's hover card. */
  subtitle?: string;
  date: string;
  /* Whom it happened to — the dead of a killing or an accident, the target of
     an attempt — one entry per person. A name here is an entry the reader can
     pick in the header search, and picking it lights every event that carries
     it. Distinct from `persons`, the tagged office-holders: both are drawn as
     portrait pills on the detail card, victims first, but only `persons` get
     pills in the chart tooltip, where the title already names the victim. */
  victims?: Victim[];
  persons?: string[];
  /* Absent means `plain`, which is what every entry in `magnitsky_events.json`
     draws — only the pinned events in `events.json` name a style. */
  style?: EventStyleName;
  /* Absent means the event belongs to no group: no switch hides it. */
  category?: EventCategory;
  /* Only on `accident` and `suicide` events; printed under the subtitle in the hover card. */
  cause?: EventCause;
  sources: Source[];
  description?: string;
  comment?: string;
}
