import moment from 'moment';
import { ganttAxisLabelFormatter, TAG_HEADER_PREFIX } from './utils';
import { escapeHtml } from './series';

const BG_MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

const AXIS_LABEL_FONT_PX = 14;
const AXIS_LABEL_FONT_FAMILY = 'Sofia Sans';
const AXIS_LABEL_BOLD_WEIGHT = 700;
const AXIS_LEFT_GUTTER = 16;
const AXIS_LEFT_MIN = 120;

function measureMaxLabelWidth(labels: string[]): number {
  if (!labels.length || typeof document === 'undefined') return 0;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return 0;
  /* Measured bold: the taxonomy headers render bold, and the gutter has to
     hold the widest label or it is cut off at the chart's left edge. */
  ctx.font = `${AXIS_LABEL_BOLD_WEIGHT} ${AXIS_LABEL_FONT_PX}px "${AXIS_LABEL_FONT_FAMILY}"`;
  let max = 0;
  for (const label of labels) {
    if (!label || label.startsWith('\0') || label.startsWith(TAG_HEADER_PREFIX)) continue;
    const w = ctx.measureText(label).width;
    if (w > max) max = w;
  }
  return Math.ceil(max);
}

export const ROLES_MAX_VISIBLE_ROWS = 40;
/* The room the x-axis labels take below the grid: the axis line, the 8px
   label margin and the 11.5px text. The scroll rail's `bottom` in
   styles.scss is the same number — change both together. */
export const XAXIS_LABELS_PX = 20;
/* The y-axis labels' inset from the axis line (ECharts' default). */
const AXIS_LABEL_MARGIN = 8;
/* A hairline above the grid. The scroll rail's `top` matches it. */
const ROLES_GRID_TOP_PX = 4;
export const ROLES_SLIDER_RIGHT_PX = 12;
export const ROLES_SLIDER_WIDTH_PX = 16;
export const ROLES_SLIDER_ID = 'roles-slider';
export const XAXIS_ZOOM_ID = 'xaxis-zoom';
/* The series the page draws, by id: the roles grid, and the event lines —
   `buildSeries` names those `line-{axisIndex}`, and the page has one axis. */
export const ROLES_SERIES_ID = 'gantt-roles';
export const EVENT_LINE_SERIES_ID = 'line-0';

/* Where the roles slider's window starts so that `lane` is inside it, moved
   as little as possible from `current`: a lane above the window lands at its
   top, one below at its bottom. The start is clamped to the rows there are —
   zero when they all fit — and `null` just keeps `current`, clamped. */
export function rolesWindowStart(lane: number | null, current: number, total: number): number {
  const span = ROLES_MAX_VISIBLE_ROWS - 1;
  const maxStart = Math.max(0, total - 1 - span);
  const clamp = (start: number) => Math.max(0, Math.min(maxStart, start));
  const start = clamp(current);
  if (lane === null || (lane >= start && lane <= start + span)) return start;
  return clamp(lane < start ? lane : lane - span);
}

export function timeline(
  series: any,
  yAxisRoles: { labels: string[]; isGroupStart: boolean[] },
  yearsAhead = 6,
  slideZoom = false,
  startZoom = 0,
  endZoom = 100,
  /* The row the roles slider's window opens on — see `rolesWindowStart`. */
  rolesStart = 0,
  /* Where the time axis begins, ISO day; the page derives it from its data. */
  axisStart = '1875-01-01',
  /* Row label → the office's full title, shown on hovering the label (only
     rows whose label abbreviates the institution have one). */
  labelTitles: Record<string, string> = {}
) {
  const toYear = moment().add(yearsAhead, 'years');
  const min = axisStart;
  const max = toYear.format('YYYY-MM-DD');

  const gridLeft = Math.max(AXIS_LEFT_MIN, measureMaxLabelWidth(yAxisRoles.labels) + AXIS_LEFT_GUTTER);

  const rolesRowCount = yAxisRoles.labels.length;
  const needsSlider = slideZoom && rolesRowCount > ROLES_MAX_VISIBLE_ROWS;

  const dataZoom: any[] = [
    {
      id: XAXIS_ZOOM_ID,
      type: 'inside',
      xAxisIndex: [0],
      start: startZoom,
      end: endZoom,
      filterMode: 'weakFilter',
    },
  ];

  if (needsSlider) {
    const maxSpan = ROLES_MAX_VISIBLE_ROWS - 1;
    dataZoom.push({
      id: ROLES_SLIDER_ID,
      type: 'slider',
      yAxisIndex: [0],
      zoomLock: true,
      startValue: rolesStart,
      endValue: rolesStart + maxSpan,
      minValueSpan: maxSpan,
      maxValueSpan: maxSpan,
      showDataShadow: false,
      showDetail: false,
      orient: 'vertical',
      right: ROLES_SLIDER_RIGHT_PX,
      top: ROLES_GRID_TOP_PX,
      bottom: XAXIS_LABELS_PX,
      width: ROLES_SLIDER_WIDTH_PX,
      brushSelect: false,
      backgroundColor: 'rgba(15, 17, 21, 0.22)',
      borderColor: 'transparent',
      fillerColor: 'rgba(15, 17, 21, 0.92)',
      handleSize: 0,
      moveHandleSize: 16,
      moveHandleStyle: {
        color: 'rgba(15, 17, 21, 0.92)',
      },
      emphasis: {
        moveHandleStyle: {
          color: '#0f1115',
        },
      },
    });
  }

  const yAxisCommon = {
    inverse: true,
    axisTick: { show: false },
    axisLine: { show: false },
    axisLabel: {
      fontFamily: 'Sofia Sans',
      fontSize: 14,
      color: '#1f2937',
      margin: AXIS_LABEL_MARGIN,
      interval: 0,
      rich: {
        tag: {
          fontFamily: 'Sofia Sans',
          fontWeight: 700,
          fontSize: 14,
          color: '#2563eb',
          padding: [0, 0, 0, 0],
        },
      },
      formatter: ganttAxisLabelFormatter(),
    },
    axisPointer: { show: false },
  };

  /* The pointer under the cursor: a dashed hairline down the grid, with the
     day it stands on printed at the axis in a small ink pill. It is a reading aid only — the
     tooltip stays with the bar under the cursor (`triggerTooltip: false`),
     and it must not light bars: an axis-triggered emphasis would lift the
     nearest bar of every row as the mouse moves, and `snap` would jump the
     line to bar starts instead of following the hand. */
  const xAxisPointer = {
    show: true,
    type: 'line',
    snap: false,
    triggerTooltip: false,
    triggerEmphasis: false,
    lineStyle: { color: '#0f1115', type: 'dashed', width: 1 },
    label: {
      show: true,
      margin: 3,
      padding: [2, 6],
      backgroundColor: '#1f2937',
      borderWidth: 0,
      shadowBlur: 0,
      color: '#ffffff',
      fontFamily: 'Sofia Sans',
      fontSize: 12,
    },
  };

  const xAxisCommon = {
    show: true,
    type: 'time',
    splitLine: { show: true, lineStyle: { color: '#e5e7eb', type: 'solid' } },
    axisTick: { show: true, lineStyle: { color: '#d1d5db' } },
    axisLine: { show: true, lineStyle: { color: '#e5e7eb' } },
    axisLabel: {
      show: true,
      hideOverlap: true,
      fontFamily: 'Sofia Sans',
      fontSize: 11.5,
      color: '#6b7280',
      formatter: (value: number) => {
        const d = new Date(value);
        const month = d.getMonth();
        const date = d.getDate();
        if (month === 0 && date === 1) return String(d.getFullYear());
        if (date === 1) return BG_MONTHS[month];
        return `${date} ${BG_MONTHS[month]}`;
      },
    },
    axisPointer: xAxisPointer,
    min,
    max,
  };

  return {
    /* Only the label formatter is global; the rest of the pointer is set on
       the axis (`xAxisPointer`), which inherits it. */
    axisPointer: {
      label: {
        formatter: (params: any) => {
          if (params.axisDimension !== 'x') return String(params.value);
          const d = new Date(params.value);
          return `${d.getDate()} ${BG_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
        },
      },
    },
    tooltip: {
      /* Styled in tailwind.css: hidden while empty, which is how a row label
         without a full title shows no tooltip (see the y-axis `tooltip`). */
      className: 'chart-tooltip',
      confine: true,
      transitionDuration: 0,
      position: (
        point: [number, number],
        _params: unknown,
        _dom: HTMLElement,
        _rect: unknown,
        size: { contentSize: [number, number]; viewSize: [number, number] }
      ) => {
        const [px, py] = point;
        const [tw, th] = size.contentSize;
        const [vw] = size.viewSize;
        let x = px + 20;
        let y = py - th - 10;
        if (x + tw > vw) x = px - tw - 20;
        if (y < 0) y = py + 20;
        return [Math.round(x), Math.round(y)];
      },
      backgroundColor: '#ffffff',
      borderColor: 'rgba(15,17,21,0.08)',
      borderWidth: 1,
      padding: 0,
      extraCssText: 'box-shadow:0 2px 8px rgba(15,17,21,0.06),0 12px 32px rgba(15,17,21,0.1);border-radius:8px;overflow:hidden;',
      textStyle: {
        fontFamily: "'Sofia Sans', sans-serif",
        fontSize: 14,
        color: '#1e293b',
      },
    },
    grid: [
      {
        top: ROLES_GRID_TOP_PX,
        bottom: XAXIS_LABELS_PX,
        right: 72,
        left: gridLeft,
        outerBoundsMode: 'none',
      },
    ],
    dataZoom,
    xAxis: [{ ...xAxisCommon, gridIndex: 0 }],
    yAxis: [
      {
        ...yAxisCommon,
        gridIndex: 0,
        /* Row labels are clickable — they open the institutions panel.
           Click params: { componentType: 'yAxis', targetType: 'axisLabel',
           value: <raw label incl. sentinels> }. */
        triggerEvent: true,
        /* The full title of an abbreviated office (`fullTitle` in roles.json).
           A label without one returns '' and the empty box is hidden by CSS —
           ECharts has no per-label switch for the axis tooltip. */
        tooltip: {
          show: true,
          formatter: (params: any) => {
            const title = labelTitles[params?.value];
            return title ? `<div style="padding:6px 10px;font-size:13px;">${escapeHtml(title)}</div>` : '';
          },
        },
        data: yAxisRoles.labels,
        splitLine: {
          show: true,
          interval: (i: number) => yAxisRoles.isGroupStart[i],
          lineStyle: { color: '#e2e8f0' },
        },
      },
    ],
    animation: false,
    series,
    textStyle: {
      fontFamily: 'Sofia Sans',
      fontSize: 14,
    },
  };
}
