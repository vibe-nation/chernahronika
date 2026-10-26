import { color as echartsColor } from 'echarts/core';
import { EventStyleName } from '../../models';

/* The event mark lines draw from a fixed set of presets rather than carrying a
   lineStyle of their own: an entry in `events.json` names one in its `style`
   field and this file holds what the name means, so re-hueing a whole class of
   events is one edit here instead of a pass over every entry that belongs to it.

   The registry is keyed by `EventStyleName` (`models/magnitsky-event.ts`), so
   the vocabulary the data may use and the presets that back it cannot drift:
   a name in one without the other does not compile. */

export interface EventLineStyle {
  color: string;
  type: string;
  width: number;
}

/* `plain` is the fallback, and it is deliberately the black hairline the
   filterable events have always drawn: `magnitsky_events.json` names no style
   at all, so anything else here would re-colour all of them at once. */
export const EVENT_LINE_STYLES: Record<EventStyleName, EventLineStyle> = {
  plain: { color: '#000', type: 'solid', width: 1 },
  default: { color: '#990000', type: 'solid', width: 1 },
  dashed: { color: '#990000', type: 'dashed', width: 1 },
  muted: { color: '#6b7280', type: 'solid', width: 1 },
  alert: { color: '#ff0000', type: 'solid', width: 3 },
  accent: { color: '#0000FF', type: 'solid', width: 2 },
  warning: { color: '#d97706', type: 'solid', width: 2 },
};

export const DEFAULT_EVENT_STYLE: EventStyleName = 'plain';

/* How far a selected line's colour moves from its preset. The saturation goes
   up by a step, not a factor, so that a near-grey like `muted` comes alive
   too; the lightness has a floor, so that a dark preset comes up as far as a
   mid-toned one does. */
const SELECTED_SATURATION_STEP = 0.45;
const SELECTED_LIGHTNESS_STEP = 0.1;
const SELECTED_LIGHTNESS_FLOOR = 0.55;

/* A brighter version of a line's colour, in the same hue, for the selected
   line. Black stays black: it has no hue to brighten, and a lighter grey would
   only stand out less. */
export function selectedEventColor(color: string): string {
  return echartsColor.modifyHSL(
    color,
    undefined,
    (saturation) => (saturation ? Math.min(saturation + SELECTED_SATURATION_STEP, 1) : 0),
    (lightness) => (lightness ? Math.max(lightness + SELECTED_LIGHTNESS_STEP, SELECTED_LIGHTNESS_FLOOR) : 0)
  );
}

/* A fresh object every call: the result is handed to ECharts as an event's
   `lineStyle`, and `highlightMarkLine` widens that object in place. */
export function eventLineStyle(name?: string): EventLineStyle {
  const preset = (name && EVENT_LINE_STYLES[name as EventStyleName]) || EVENT_LINE_STYLES[DEFAULT_EVENT_STYLE];
  return { ...preset };
}
