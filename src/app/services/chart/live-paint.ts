import { graphic } from 'echarts/core';
import type { ECharts } from 'echarts/core';
import type { SeriesModel } from 'echarts/types/dist/shared';
import MarkerModel from 'echarts/lib/component/marker/MarkerModel.js';
import { EVENT_LINE_SERIES_ID, ROLES_SERIES_ID } from './chart';
import { GanttValue, SEL_DIMMED, V } from './content';
import { BAR_PART, FUTURE_DIM_FACTOR } from './series';

/* The opacity sliders' live paint. A `setOption` re-renders every series on
   the chart — 25 ms, whatever changed — and a slider drag sends an input
   event per frame, so the drag restyles the zrender elements ECharts has
   already built instead: a 4 ms repaint. The chart's data still carries the
   old opacity until the drag ends, when the page commits it the usual way
   (`commit`), so the next real render draws what the slider left. */

/* What zrender hands back for an element: a group with named children, or a
   lone shape with a style of its own. */
interface Painted {
  childOfName?(name: string): Painted | null;
  setStyle?(style: { opacity: number }): void;
}

/* `getModel` is private on the typed instance; it is how ECharts' own views
   reach the series models, and the only way to the elements by data index. */
function seriesById(chart: ECharts, id: string): SeriesModel | undefined {
  const model = (chart as unknown as { getModel(): { getSeries(): SeriesModel[] } }).getModel();
  return model.getSeries().find((series) => series.id === id);
}

function setOpacity(el: Painted | null | undefined, opacity: number): void {
  el?.setStyle?.({ opacity });
}

/** Redraws every `SEL_DIMMED` bar of the roles series at `dim`, each part at
    the opacity `renderItem` would give it — the lit bars are not touched.
    Returns the number of bars repainted. */
export function paintDimOpacity(chart: ECharts, dim: number): number {
  const series = seriesById(chart, ROLES_SERIES_ID);
  if (!series) return 0;
  const data = series.getData();
  let painted = 0;
  for (let i = 0; i < data.count(); i++) {
    const value = series.getRawValue(i) as GanttValue;
    if (value[V.sel] !== SEL_DIMMED) continue;
    const el = data.getItemGraphicEl(i) as Painted | undefined;
    if (!el) continue;
    if (el.childOfName) {
      setOpacity(el.childOfName(BAR_PART.past), dim);
      setOpacity(el.childOfName(BAR_PART.future), FUTURE_DIM_FACTOR * dim);
      setOpacity(el.childOfName(BAR_PART.accent), dim);
      setOpacity(el.childOfName(BAR_PART.label), dim);
    } else {
      setOpacity(el, dim); // the unserved rest of a term: one hatched rect
    }
    painted++;
  }
  return painted;
}

/** Redraws every event line not in `lit` at `restOpacity`; the lit ones — the
    selected line and the search hits — keep theirs. Returns the number of
    lines repainted. */
export function paintLineOpacity(chart: ECharts, restOpacity: number, lit: ReadonlySet<string>): number {
  const series = seriesById(chart, EVENT_LINE_SERIES_ID);
  if (!series) return 0;
  const data = MarkerModel.getMarkerModelFromSeries(series, 'markLine')?.getData();
  if (!data) return 0;
  let painted = 0;
  for (let i = 0; i < data.count(); i++) {
    if (lit.has(data.getName(i))) continue;
    const el = data.getItemGraphicEl(i) as Painted | undefined;
    const line = el?.childOfName?.('line');
    if (!line) continue;
    setOpacity(line, restOpacity);
    painted++;
  }
  return painted;
}

/** Makes the event lines outside `hoverable` deaf to the pointer — no hover,
    no tooltip, no click; the cursor passes through to the bars beneath — and
    every line hearing again for `null`. ECharts has no per-item `silent` for a
    markLine, so it is set on the zrender elements, and since ECharts reuses
    those across a `setOption` without resetting the flag, the page calls this
    after every one that can touch the lines. Returns the number of silenced
    lines. */
export function setLineHoverable(chart: ECharts, hoverable: ReadonlySet<string> | null): number {
  const series = seriesById(chart, EVENT_LINE_SERIES_ID);
  if (!series) return 0;
  const data = MarkerModel.getMarkerModelFromSeries(series, 'markLine')?.getData();
  if (!data) return 0;
  let silenced = 0;
  for (let i = 0; i < data.count(); i++) {
    const el = data.getItemGraphicEl(i) as { silent?: boolean } | undefined;
    if (!el) continue;
    const silent = hoverable !== null && !hoverable.has(data.getName(i));
    el.silent = silent;
    if (silent) silenced++;
  }
  return silenced;
}

/* The just-closed line's glow: a wide, soft band in the line's own colour
   under the line, lit at once, held, then faded out while the line returns
   to its resting opacity — about two seconds in all. A canvas shadow alone
   cannot do it: around a 1 px line it spreads to a few percent alpha. */
const FLASH_HALO_NAME = 'closed-flash-halo';
const FLASH_HALO_WIDTH = 10;
const FLASH_HALO_OPACITY = 0.45;
const FLASH_HALO_BLUR = 8;
const FLASH_HOLD_MS = 400;
const FLASH_MS = 2200;
const FLASH_SCOPE = 'closed-flash';

/* The parts of a zrender path the glow drives, through the element's own
   animator. */
interface FlashAnimator {
  scope?: string;
  when(time: number, props: { opacity: number }): FlashAnimator;
  start(easing?: string): FlashAnimator;
  done(cb: () => void): FlashAnimator;
  aborted(cb: () => void): FlashAnimator;
}
interface FlashLineEl {
  style: { stroke?: string; opacity?: number };
  shape: { x1: number; y1: number; x2: number; y2: number };
  z: number;
  z2: number;
  parent?: { add(el: unknown): void; remove(el: unknown): void } | null;
  animate(key: string, loop?: boolean): FlashAnimator;
  stopAnimation(scope?: string): void;
  setStyle(style: { opacity: number }): void;
}

export interface FlashHandle {
  /** Cuts the glow short and puts the line back at rest. */
  stop(): void;
  /** Whether something other than `stop` ended the glow while it would still
      be fading — a render, such as the resize a closing side panel sets off,
      stops every animation on the line. Past the glow's own length it is no
      longer cut, so a late replay never flashes an old close. */
  cut(): boolean;
}

/** Lights the event line named `name` — the one the reader just closed — at
    full opacity with a soft band in its own colour beneath it, and fades both
    back to the line's resting look, on the zrender elements alone: no frame
    costs a `setOption`. The band lives in the line's own group, so it sits
    where the line does; the line's animator is what any ECharts render
    stops, and the band goes with it rather than stand where the line was.
    Returns the glow's handle, or `null` when no such line is drawn. */
export function flashLine(chart: ECharts, name: string): FlashHandle | null {
  const series = seriesById(chart, EVENT_LINE_SERIES_ID);
  if (!series) return null;
  const data = MarkerModel.getMarkerModelFromSeries(series, 'markLine')?.getData();
  if (!data) return null;
  for (let i = 0; i < data.count(); i++) {
    if (data.getName(i) !== name) continue;
    const el = data.getItemGraphicEl(i) as Painted | undefined;
    const line = el?.childOfName?.('line') as unknown as FlashLineEl | null | undefined;
    const group = line?.parent;
    if (!line || !group) return null;
    const rest = line.style.opacity ?? 1;
    const color = line.style.stroke ?? '#000';
    const halo = new graphic.Line({
      name: FLASH_HALO_NAME,
      shape: { ...line.shape },
      style: { stroke: color, lineWidth: FLASH_HALO_WIDTH, opacity: FLASH_HALO_OPACITY, shadowBlur: FLASH_HALO_BLUR, shadowColor: color, lineCap: 'round' },
      silent: true,
      z: line.z,
      z2: line.z2 - 1,
    });
    group.add(halo);
    halo.animate('style', false).when(FLASH_HOLD_MS, { opacity: FLASH_HALO_OPACITY }).when(FLASH_MS, { opacity: 0 }).start('cubicOut');
    const dropHalo = () => {
      halo.stopAnimation();
      group.remove(halo);
    };

    line.setStyle({ opacity: 1 });
    const animator = line.animate('style', false);
    /* `animate` leaves the scope unset, and `stopAnimation` stops by scope:
       named, the stop cuts this glow and nothing ECharts runs on the line. */
    animator.scope = FLASH_SCOPE;
    animator.when(FLASH_HOLD_MS, { opacity: 1 }).when(FLASH_MS, { opacity: rest });
    const startedAt = Date.now();
    let aborted = false;
    let stopped = false;
    let done = false;
    animator.done(() => {
      done = true;
      dropHalo();
    });
    animator.aborted(() => {
      aborted = true;
      dropHalo();
    });
    animator.start('cubicOut');
    return {
      /* A glow that already ran out leaves the line to whatever painted it
         since: putting back its old rest would undo that paint. */
      stop: () => {
        if (done || aborted || stopped) return;
        stopped = true;
        line.stopAnimation(FLASH_SCOPE);
        dropHalo();
        line.setStyle({ opacity: rest });
      },
      cut: () => aborted && !stopped && Date.now() - startedAt < FLASH_MS,
    };
  }
  return null;
}
