import * as echarts from 'echarts/core';
import { humanDateDiff, humanDate, humanRangeEnd } from '../utils';
import moment from 'moment/moment';
import {
  assignLanes,
  groupsByTag,
  stringToColor,
  stringToMonoColor,
  needsDarkText,
  hexToRgba,
  MARK_LINE_EMPHASIS_WIDTH,
  SANCTION_COLOR,
  SANCTION_ROLE_NAME,
} from './utils';
import { EventContent, GanttContent, GanttItem, GanttValue, SEL_DIMMED, SEL_NONE, SEL_RELATED, SEL_SELECTED, V, decodeLabel, encodeLabel } from './content';
import { PersonPhoto, exactNameKey, indexPeople } from '../person-photo';
import { PersonPill, personPillsHtml, toPersonPills } from '../person-pill';
import { electionSeatsHtml, formatPercent } from '../elections';
import { eventLineStyle } from './event-styles';
import { Election, EventCause } from '../../models';
import { eventCauseLabel } from '../event-categories';

const MIN_LANE_HEIGHT_FOR_LABEL = 12;
/* The name inside a bar: drawn and measured in the same font. */
const LABEL_FONT_SIZE = 13;
const LABEL_FONT = `${LABEL_FONT_SIZE}px "Sofia Sans"`;
/* Clears the emphasis z2 lift (1) with room to spare, so the name inside a bar
   stays on top of it whether the bar is hovered, selected or at rest. */
const LABEL_Z2 = 5;
/* The names `renderItem` gives a bar's parts, so the opacity sliders' live
   paint (`live-paint.ts`) can find each one on the chart. */
export const BAR_PART = { past: 'past', future: 'future', accent: 'accent', label: 'label', mandate: 'mandate' } as const;
/* The unserved rest of a dimmed term is drawn this much fainter than the
   served part — here and in the live paint. */
export const FUTURE_DIM_FACTOR = 0.25;
const MARK_LINE_HALO_Z = 19;
const textWidthCache = new Map<string, number>();

/* The office's term in force today, when the law fixes its end: of the terms in
   a group's `mandate`, only the one still running reaches past now. */
function runningTerm(mandate: any[] | undefined, now: number): any | undefined {
  return mandate?.find((m: any) => m.value[1] !== null && +new Date(m.value[0]) <= now && now < +new Date(m.value[1]));
}

/* Diagonal stripes in the holder's colour over a faint wash of it: the same bar
   carried on, but plainly a term not yet served. Drawn at device resolution and
   scaled back, so the stripes stay crisp on a high-DPI screen. One per colour,
   strength and pixel ratio — `hover` is the denser, darker version shown under
   the cursor, and a browser zoom changes the ratio, so a tile drawn for the old
   one would come back blurred. */
const hatchCache = new Map<string, any>();
function mandateHatch(color: string, hover = false): any {
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const key = `${color}|${hover}|${dpr}`;
  const cached = hatchCache.get(key);
  if (cached) return cached;
  const size = 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = hexToRgba(color, hover ? 0.3 : 0.12);
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = hexToRgba(color, hover ? 0.85 : 0.5);
  ctx.lineWidth = hover ? 2 : 1.5;
  ctx.beginPath();
  /* The diagonal plus its two wrapped corner stubs tile without a seam. */
  ctx.moveTo(0, size);
  ctx.lineTo(size, 0);
  ctx.moveTo(-1, 1);
  ctx.lineTo(1, -1);
  ctx.moveTo(size - 1, size + 1);
  ctx.lineTo(size + 1, size - 1);
  ctx.stroke();
  const pattern = { image: canvas, repeat: 'repeat', scaleX: 1 / dpr, scaleY: 1 / dpr };
  hatchCache.set(key, pattern);
  return pattern;
}

/**
 * @param people Portrait roster used to illustrate each bar.
 * @param personFromGroup Where the person's name sits. On the roles grid it is
 *   `item.name` (the office is the group); on the Magnitsky grid the two are swapped —
 *   the group is the sanctioned person and `item.name` is the sanction itself — so that
 *   grid passes `true`.
 * @param mono Grey shades for every bar, overriding the name hash, the
 *   sanction red and an explicit `item.color` (the parliament party colours).
 */
export function buildGanttChart(groups: any, index = 0, z = 1, seriesId: string, people: readonly PersonPhoto[] = [], personFromGroup = false, mono = false) {
  const data: GanttItem[] = [];
  let baseIndex = 0;
  const { groups: sorted, tagAt } = groupsByTag(groups);
  /* One normalisation per roster entry, not one per entry per bar. */
  const byName = indexPeople(people);

  sorted.forEach((group: any, groupIdx: number) => {
    if (tagAt.has(groupIdx)) {
      baseIndex += 1;
    }
    const items = group.items;

    items.sort((a: any, b: any) => {
      const aValue = a.name || '';
      const bValue = b.name || '';
      return aValue === '' && bValue !== '' ? -1 : aValue !== '' && bValue === '' ? 1 : 0;
    });

    const lanes = items.length ? assignLanes(items) : [];
    const totalLanes = items.length ? Math.max(...lanes) + 1 : 1;

    items.forEach((item: any, idx: number) => {
      const from = new Date(item.value[0]).getTime();
      const to = item.value[1] === null ? new Date().getTime() : new Date(item.value[1]).getTime();
      const isOngoing = item.value[1] === null;
      const name = item.name ?? '';
      /* An explicit `item.color` overrides the name hash — for rows whose bars
         are a deliberate scale rather than one hue per distinct name (the
         budget-periods row on /budget). */
      const color = mono ? stringToMonoColor(name) : (item.color ?? (name === SANCTION_ROLE_NAME ? SANCTION_COLOR : stringToColor(name)));

      const content: GanttContent = {
        /* Group, name and start day: the same person can hold the same office
           twice, and only the day tells those two bars apart. */
        id: `${group.name}|${name}|${item.value[0]}`,
        chart: 'gantt',
        group: group.name,
        groupTitle: group.fullTitle,
        title: item.title,
        name: name,
        description: item?.description,
        comment: item?.comment,
        sources: item.sources,
        period: [from, to],
        from: from,
        to: to,
        type: item.type,
        info: item.info ?? '',
        /* Resolved once here so the tooltip and the detail card, which read the
           same `content`, can never disagree about who this bar shows. Exact match
           only — see indexPeople and personByExactName. */
        photo: byName.get(exactNameKey(personFromGroup ? group.name : name))?.photo,
        /* Tells the tooltip which of its two headings the portrait belongs beside. */
        photoOnGroup: personFromGroup,
        /* A Народно събрание bar carries the election that returned it — hung on
           the item by `attachElections` at load. Read by the tooltip and the card. */
        election: item.election,
      };
      const value: GanttValue = [
        baseIndex + lanes[idx],
        from,
        to,
        encodeLabel(item.name),
        item?.type ?? 'null',
        item.style ?? 'gantt',
        isOngoing ? 1 : 0,
        SEL_NONE,
        1,
      ];
      data.push({ content, name, value, itemStyle: { color } });
    });

    /* The rest of the office's current term, from now to the day it legally
       ends, in the lane and colour of whoever holds it now — the holder's bar
       stops at now, and this carries it on to the end of the term. A vacant
       office draws nothing: with no one in the post there is no one to carry
       the term on. Not an item of the group, so `assignLanes` (and the row count
       in buildGanttCategories) never sees it: it starts where every ongoing bar
       ends. */
    const now = Date.now();
    const term = runningTerm(group.mandate, now);
    let holderIdx = -1;
    items.forEach((item: any, idx: number) => {
      if (item.value[1] !== null) return;
      if (holderIdx < 0 || item.value[0] > items[holderIdx].value[0]) holderIdx = idx;
    });
    if (term && holderIdx >= 0) {
      const holder = items[holderIdx];
      const holderName = holder.name ?? '';
      const color = mono ? stringToMonoColor(holderName) : (holder.color ?? stringToColor(holderName));
      const termFrom = new Date(term.value[0]).getTime();
      const termTo = new Date(term.value[1]).getTime();

      const content: GanttContent = {
        id: `${group.name}|мандат|${term.value[0]}`,
        chart: 'gantt',
        group: group.name,
        groupTitle: group.fullTitle,
        title: 'Мандат',
        name: '',
        comment: term.comment,
        sources: term.sources,
        period: [termFrom, termTo],
        from: termFrom,
        to: termTo,
        type: 'mandate',
        info: '',
      };
      const value: GanttValue = [baseIndex + lanes[holderIdx], now, termTo, encodeLabel(undefined), 'mandate', 'gantt', 0, SEL_NONE, 1];
      data.push({ content, name: '', value, itemStyle: { color } });
    }

    baseIndex += totalLanes;
  });

  return {
    type: 'custom',
    id: seriesId,
    tooltip: {
      formatter: timeRangeLabel,
    },
    renderItem: function (params: any, api: any) {
      const type = api.value(V.type);
      const style = api.value(V.style);
      const ongoing = api.value(V.ongoing) === 1;
      const selState = api.value(V.sel);
      const isClicked = selState === SEL_SELECTED;
      const isLit = isClicked || selState === SEL_RELATED;
      const dimFactor = selState === SEL_DIMMED ? (api.value(V.dim) as number) : 1;

      const label = decodeLabel(api.value(V.label));

      const categoryIndex = api.value(V.lane);
      const start = api.coord([api.value(V.from), categoryIndex]);
      const end = api.coord([api.value(V.to), categoryIndex]);

      /* The clicked bar grows into the gap its lane already leaves free, so it
         reads as raised out of the row without touching the lane above. The
         growth is proportional — thin lanes on a crowded row keep their gap. */
      const laneHeight = api.size([0, 1])[1] * (isClicked ? 0.98 : 0.8);
      const laneY = start[1] - laneHeight / 2;
      const barWidth = end[0] - start[0];

      const coordSys = {
        x: params.coordSys.x,
        y: params.coordSys.y,
        width: params.coordSys.width,
        height: params.coordSys.height,
      };

      const mainColor = api.visual('color');

      /* The unserved rest of a term: striped, unoutlined and square on the left,
         where it meets the holder's bar at the now line. Under the cursor the
         hatch turns denser and darker. */
      if (type === 'mandate') {
        const termShape = echarts.graphic.clipRectByRect({ x: start[0], y: laneY, width: barWidth, height: laneHeight }, coordSys);
        if (!termShape) return null;
        return {
          type: 'rect',
          name: BAR_PART.mandate,
          shape: { ...termShape, r: [0, 3, 3, 0] },
          style: {
            fill: mandateHatch(mainColor),
            opacity: isLit ? 1 : dimFactor,
          },
          emphasis: {
            style: {
              fill: mandateHatch(mainColor, true),
              opacity: 1,
            },
          },
        };
      }

      const accentW = Math.min(4, barWidth);
      const visibleStartX = Math.max(start[0], coordSys.x);
      const visibleEndX = Math.min(end[0], coordSys.x + coordSys.width);
      const visibleWidth = visibleEndX - visibleStartX;

      let labelWidth = textWidthCache.get(label);
      if (labelWidth === undefined) {
        labelWidth = echarts.format.getTextRect(label, LABEL_FONT).width;
        textWidthCache.set(label, labelWidth);
      }
      const text = label && visibleWidth > labelWidth + accentW + 16 && barWidth >= 60 && laneHeight >= MIN_LANE_HEIGHT_FOR_LABEL ? label : '';

      const nowX = api.coord([Date.now(), categoryIndex])[0];
      const splitX = Math.min(Math.max(nowX, start[0]), end[0]);
      const hasPast = splitX > start[0];
      const hasFuture = splitX < end[0];

      const pastShape = hasPast ? echarts.graphic.clipRectByRect({ x: start[0], y: laneY, width: splitX - start[0], height: laneHeight }, coordSys) : null;

      const futureShape = hasFuture ? echarts.graphic.clipRectByRect({ x: splitX, y: laneY, width: end[0] - splitX, height: laneHeight }, coordSys) : null;

      const accentShape = echarts.graphic.clipRectByRect({ x: start[0], y: laneY, width: accentW, height: laneHeight }, coordSys);

      const pastR: any = hasFuture ? [3, 0, 0, 3] : ongoing ? [3, 0, 0, 3] : [3, 3, 3, 3];
      const futureR: any = hasPast ? [0, 3, 3, 0] : [3, 3, 3, 3];

      const pastOpacity = isLit ? 1 : dimFactor;
      const futureOpacity = isLit ? 0.55 : FUTURE_DIM_FACTOR * dimFactor;
      /* The clicked bar has to stay findable among a whole career lit at once,
         so it alone gets the ink ring and the shadow beneath it — one element
         per selection, which is what keeps the blur affordable. Its relatives
         keep the plain hairline, a step up from the resting one. */
      const pastStroke = isClicked ? '#0f172a' : isLit ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.22)';
      const futureStroke = isClicked ? 'rgba(15,23,42,0.6)' : isLit ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.1)';
      const clickedShadow = isClicked ? { shadowBlur: 7, shadowColor: 'rgba(15,23,42,0.45)', shadowOffsetY: 1 } : null;
      const darkText = needsDarkText(mainColor, pastOpacity);

      const textX = visibleStartX + accentW + 6;
      const textY = laneY + laneHeight / 2;

      const markLineBorder = style === 'markLine';

      return (
        (pastShape || futureShape) && {
          type: 'group',
          children: [
            pastShape && {
              type: 'rect',
              name: BAR_PART.past,
              transition: ['shape'],
              shape: { ...pastShape, r: pastR },
              style: {
                fill: mainColor,
                stroke: markLineBorder ? '#000' : pastStroke,
                lineWidth: markLineBorder || isClicked ? 2 : 1,
                opacity: pastOpacity,
                /* Only the visible half carries it: a shadow on both halves
                   draws a seam down the middle where the two rects meet. */
                ...(clickedShadow ?? {}),
              },
              emphasis: {
                style: {
                  opacity: Math.min(pastOpacity + 0.1, 1),
                  stroke: 'rgba(0,0,0,0.55)',
                  lineWidth: 1.5,
                },
              },
            },
            futureShape && {
              type: 'rect',
              name: BAR_PART.future,
              shape: { ...futureShape, r: futureR },
              style: {
                fill: mainColor,
                stroke: futureStroke,
                lineWidth: isClicked ? 2 : 1,
                opacity: futureOpacity,
                ...(hasPast ? {} : (clickedShadow ?? {})),
              },
              emphasis: {
                style: {
                  opacity: Math.min(futureOpacity + 0.15, 1),
                },
              },
            },
            accentShape && {
              type: 'rect',
              name: BAR_PART.accent,
              shape: { ...accentShape, r: [3, 0, 0, 3] },
              style: {
                fill: 'rgba(0,0,0,0.28)',
                opacity: dimFactor,
              },
            },
            text
              ? {
                  type: 'text',
                  name: BAR_PART.label,
                  /* Custom series stamp `z2EmphasisLift = 1` on every element they
                     create (CustomView.js), so hovering a bar lifts its rects from
                     z2 0 to 1 — above this label, which is a sibling rather than a
                     child of the rect, and the opaque bar then paints over its own
                     name. Sitting the label above the lift is what keeps it
                     readable under the cursor. */
                  z2: LABEL_Z2,
                  style: {
                    text,
                    x: textX,
                    y: textY,
                    fill: darkText ? '#1e293b' : '#FFF',
                    fontFamily: 'Sofia Sans',
                    fontSize: LABEL_FONT_SIZE,
                    textAlign: 'left',
                    textVerticalAlign: 'middle',
                    width: Math.max(0, visibleEndX - textX - 6),
                    overflow: 'truncate',
                    opacity: dimFactor,
                  },
                }
              : null,
          ].filter(Boolean),
        }
      );
    },
    encode: {
      x: [V.from, V.to],
      y: V.lane,
    },
    data: data,
    z: z,
    xAxisIndex: index,
    yAxisIndex: index,
  };
}

export function buildMarkLineItems(items: any[], showLabels = false, seriesName = '', style: any = undefined): any[] {
  return items.map((item: any) => {
    const axis: any = {};
    if (item.date) axis.xAxis = item.date;
    if (item.value) axis.yAxis = item.value;

    /* An event names a preset, it does not carry a lineStyle — see
       `event-styles.ts`. An unnamed one gets `plain`, which is what the
       filterable events in `magnitsky_events.json` have always drawn. */
    const lineStyle = eventLineStyle(item?.style);

    const label = showLabels ? { show: true, position: 'start', formatter: item?.name ?? '' } : { show: false };

    const content: EventContent = {
      name: item.name ?? seriesName,
      subtitle: item.subtitle,
      sincePrevious: item.sincePrevious,
      sources: item.sources,
      description: item.description,
      comment: item.comment,
      date: item.date,
      victims: item.victims ?? [],
      nicknames: item.nicknames,
      persons: item.persons ?? [],
      /* Portraits for the tooltip pills; resolved by the caller, which is the
         only place that holds the sanctioned-people roster. A caller that
         skips them still gets named pills, just with initials for portraits. */
      personPills: item.personPills ?? toPersonPills(item.persons ?? [], []),
      lineStyle,
    };

    return {
      name: item?.name,
      label,
      content,
      ...(style ?? {}),
      ...axis,
      lineStyle,
    };
  });
}

export function buildMarkLine(items: any, showLabels: boolean, xAxisIndex = 0, yAxisIndex = 0, seriesName: string, seriesId: string, style: any, text = '') {
  const data = buildMarkLineItems(items, showLabels, seriesName, style);
  const seriesColor = style?.[seriesName]?.lineStyle.color;

  return {
    type: 'line',
    id: seriesId,
    name: seriesName,
    data: [],
    markLine: {
      z: 20,
      data: data,
      tooltip: {
        formatter: function (params: any) {
          if (params.data.xAxis) {
            const color = seriesColor ?? params.data?.lineStyle?.color ?? '#000066';
            const title = text.length > 0 ? text.replace('{name}', params.data.name) : params.data.name || seriesName;
            const persons: PersonPill[] = params.data?.content?.personPills ?? [];
            /* The day is the item's own `date`, never `params.data.value`: that
               is the axis value, which ECharts parses as *local* midnight, and
               read back in UTC (humanDate) it is the evening before for anyone
               east of Greenwich. */
            const date = params.data?.content?.date ?? params.data.value;
            return renderEventTooltip(color, title, date, persons, params.data?.content?.subtitle, params.data?.content?.sincePrevious);
          } else {
            const color = seriesColor ?? params.data?.lineStyle?.color ?? '#000066';
            const value = params.data.value;
            const title = text.length > 0 ? text.replace('{name}', params.data.name) : params.data.name;

            return `<div style="font-family:'Sofia Sans',sans-serif;max-width:360px;min-width:180px;border-left:4px solid ${color};padding:12px 14px;white-space:normal;word-wrap:break-word;">
              <div style="font-size:14px;font-weight:700;color:#0f1115;margin-bottom:6px;">${escapeHtml(title)}</div>
              <div style="font-size:13px;font-weight:600;color:#1f2937;">${escapeHtml(String(value))}%</div>
            </div>`;
          }
        },
      },
      silent: false,
      animation: false,
      symbol: 'none',
      /* The hover: ECharts swaps the line under the cursor into this state and
         back out of it inside zrender — a 2 ms repaint, no setOption. Only the
         width and the opacity are set, so the line keeps its own colour and
         dash; a dimmed line comes up to full opacity exactly as a lit one
         does. The rims stay with the selected line and the search hits
         (`paintEventLineData`): one zrender state cannot draw a second,
         wider stroke under the line. */
      emphasis: {
        lineStyle: {
          width: MARK_LINE_EMPHASIS_WIDTH,
          opacity: 1,
        },
      },
    },
    xAxisIndex: xAxisIndex,
    yAxisIndex: yAxisIndex,
    color: seriesColor,
    z: 20,
  };
}

/* The white rim behind an emphasised event line lives in its own series rather
   than as extra entries in `line-{idx}`'s markLine data: growing that array
   re-binds the hovered element to a neighbouring data item, and ECharts then
   reports the wrong event for every subsequent hover. Silent, so it is never a
   hover or click target itself, and `z` one below the lines so it paints under
   them but still above the gantt bars. */
export function buildMarkLineHalo(xAxisIndex: number, yAxisIndex: number, seriesId: string) {
  return {
    type: 'line',
    id: seriesId,
    data: [],
    silent: true,
    markLine: {
      z: MARK_LINE_HALO_Z,
      data: [],
      silent: true,
      animation: false,
      symbol: 'none',
      label: { show: false },
      tooltip: { show: false },
      emphasis: { disabled: true },
    },
    xAxisIndex,
    yAxisIndex,
    z: MARK_LINE_HALO_Z,
  };
}

export function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* An event line's tooltip, for an event off the chart: the chronicle shows it
   on hover over a headline, so the row and its line read the same. The colour
   is the line's own — what the formatter above falls back to when the series
   carries no style, as the page's events series never does. */
export function eventTooltipHtml(
  event: { title: string; date: string; style?: string; subtitle?: string; cause?: EventCause },
  persons: PersonPill[],
  sincePrevious?: string | null
): string {
  return renderEventTooltip(eventLineStyle(event.style).color, event.title, event.date, persons, event.subtitle, sincePrevious, eventCauseLabel(event.cause));
}

/* `sincePrevious` is the „1 месец и 3 дни от предишното убийство“ line — see
   `sincePreviousEvent`; it sits under the date, in the date's grey. `cause` is
   „Самоубийство (официална версия)“ and the like — see `eventCauseLabel`; it
   closes the title block, marked with a dot in the event's colour. */
function renderEventTooltip(
  color: string,
  title: string,
  dateValue: number | string,
  persons: PersonPill[],
  subtitle?: string,
  sincePrevious?: string | null,
  cause?: string | null
): string {
  const now = Date.now();
  const eventMs = new Date(dateValue).getTime();
  const isPast = eventMs < now;
  const diffText = isPast ? `преди ${humanDateDiff(eventMs, now)}` : `след ${humanDateDiff(now, eventMs)}`;

  const dateStr = humanDate(eventMs);
  const safeTitle = escapeHtml(title);
  const spine = `<span style="position:absolute;left:0;top:0;bottom:0;width:4px;background:${color};"></span>`;

  /* pre-line: a title that is a dialogue keeps its lines, split on \n. */
  const titleBlock = `
    <div style="padding:18px 22px 14px 22px;position:relative;">
      <span aria-hidden="true" style="position:absolute;left:12px;top:8px;font-family:Georgia,'Times New Roman',serif;font-size:44px;line-height:1;color:${hexToRgba(color, 0.18)};font-weight:700;user-select:none;">„</span>
      <p style="margin:0;padding:0 0 0 22px;font-size:17px;font-weight:500;line-height:1.42;color:#0f1115;letter-spacing:-0.005em;max-width:52ch;white-space:pre-line;">${safeTitle}</p>
      ${subtitle ? `<p style="margin:4px 0 0 0;padding:0 0 0 22px;font-size:14.5px;font-weight:500;line-height:1.35;color:#0f1115;max-width:52ch;">${escapeHtml(subtitle)}</p>` : ''}
      ${cause ? `<p style="margin:8px 0 0 0;padding:0 0 0 22px;display:flex;align-items:center;gap:7px;font-size:13.5px;font-weight:600;line-height:1.3;color:rgba(15,17,21,0.72);"><span aria-hidden="true" style="flex:none;width:7px;height:7px;border-radius:50%;background:${color};"></span>${escapeHtml(cause)}</p>` : ''}
    </div>`;

  const dashedRule = `<div style="margin:0 22px;border-top:1px dashed rgba(15,17,21,0.14);"></div>`;

  const dateRow = `
    <div style="padding:11px 22px 12px 22px;display:flex;align-items:baseline;justify-content:space-between;gap:14px;flex-wrap:wrap;line-height:1.3;">
      <span style="font-size:15.5px;font-weight:700;color:#0f1115;letter-spacing:-0.005em;font-variant-numeric:tabular-nums;white-space:nowrap;">
        ${escapeHtml(dateStr)}
      </span>
      <span style="font-size:15.5px;font-weight:500;color:#0f1115;letter-spacing:-0.005em;white-space:nowrap;">
        ${escapeHtml(diffText)}
      </span>
    </div>
    ${sincePrevious ? `<div style="padding:0 22px 12px 22px;margin-top:-6px;font-size:14px;font-weight:500;line-height:1.3;color:#0f1115;">${escapeHtml(sincePrevious)}</div>` : ''}`;

  /* Same pill as the detail card's, styled by the global `.person-pill` rules — see
     `services/person-pill.ts`. Everything else in this tooltip is styled inline. */
  let personsBlock = '';
  if (persons.length > 0) {
    personsBlock = `
      <div class="person-pills--large" style="padding:0 22px 16px 22px;display:flex;flex-wrap:wrap;gap:6px;">
        ${personPillsHtml(persons)}
      </div>`;
  }

  return `<div style="position:relative;font-family:'Sofia Sans',sans-serif;max-width:500px;min-width:320px;background:#ffffff;color:#0f1115;white-space:normal;word-wrap:break-word;">
    ${spine}
    ${titleBlock}
    ${dashedRule}
    ${dateRow}
    ${personsBlock}
  </div>`;
}

export function buildCurrentDateLine(axisIndex = 0) {
  /* The current moment, not today's midnight: ongoing bars end at `now` and split
     past/future there too, so a midnight line would leave them running up to a
     day past it — visible as soon as the chart is zoomed in. */
  const currentDate = new Date();

  const dateDisplay = moment().format('D MMMM YYYY');

  const result: any = {
    type: 'line',
    data: [],
    markLine: {
      z: 20,
      /* A markLine has no stroke of its own, so the 1px outline is a wider, darker
         copy drawn first, with the green line painted down its middle. */
      data: [
        {
          xAxis: currentDate.getTime(),
          lineStyle: {
            color: '#00873d',
            type: 'solid',
            width: 5,
          },
          label: {
            show: false,
          },
        },
        {
          xAxis: currentDate.getTime(),
          lineStyle: {
            color: '#00e676',
            type: 'solid',
            width: 3,
          },
          label: {
            show: false,
          },
        },
      ],
      tooltip: {
        formatter: () =>
          `<div style="font-family:'Sofia Sans',sans-serif;min-width:160px;border-left:4px solid #00e676;padding:10px 14px;">
            <div style="font-size:13px;font-weight:700;color:#00873d;margin-bottom:4px;">Днес</div>
            <div style="font-size:14px;font-weight:600;color:#0f1115;">${dateDisplay}</div>
          </div>`,
      },
      silent: false,
      animation: false,
      symbol: 'none',
    },
    xAxisIndex: axisIndex,
    yAxisIndex: axisIndex,
    z: 20,
  };

  return result;
}

function timeRangeLabel(params: any) {
  const c: GanttContent | undefined = params.data?.content;
  if (!c) return '';

  const fromTxt = humanDate(c.from);
  const toTxt = humanRangeEnd(c.to);
  const diff = humanDateDiff(c.from, c.to ?? new Date().getTime());
  const fill = params.data?.itemStyle?.color ?? params.color ?? '#3b82f6';

  /* Every data field is escaped, as the event tooltip's are: the card prints
     the same text through Angular's interpolation, so a `<` or `&` in a comment
     has to read the same here rather than break the markup. */
  const rawTitle = c.name || c.title || '';
  const title = escapeHtml(rawTitle);
  const desc = c.description ? `<div style="color:#4b5563;font-size:13px;margin-top:10px;line-height:1.5;">${escapeHtml(c.description)}</div>` : '';
  const comment = c.comment ? `<div style="color:#4b5563;font-size:13px;font-style:italic;margin-top:8px;line-height:1.5;">${escapeHtml(c.comment)}</div>` : '';
  const election = c.election ? electionTooltipHtml(c.election) : '';

  /* Only people we have a portrait of get one — no initials fallback, so the tooltip
     for the many people without a photo keeps its original shape. */
  const portrait = c.photo
    ? `<img src="${escapeHtml(c.photo)}" alt="" aria-hidden="true" style="width:28px;height:28px;border-radius:50%;object-fit:cover;object-position:center 30%;flex:0 0 auto;background:#f4f5f7;" />`
    : '';

  /* The portrait always sits beside the person's name, which is the title on the roles
     grid and the group line on the Magnitsky one (there the title is the sanction). */
  const portraitOnGroup = !!portrait && !!c.photoOnGroup;
  const groupText = `<div style="font-size:15px;font-weight:700;color:#4b5563;">${escapeHtml(c.group)}</div>`;
  const groupLine =
    !c.group || c.group === rawTitle
      ? ''
      : portraitOnGroup
        ? `<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">${portrait}${groupText}</div>`
        : `<div style="margin-bottom:8px;">${groupText}</div>`;

  return `<div style="font-family:'Sofia Sans',sans-serif;max-width:420px;min-width:220px;border-left:4px solid ${fill};padding:14px 16px;white-space:normal;word-wrap:break-word;">
    ${groupLine}
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
      ${portraitOnGroup ? '' : portrait}
      <div style="font-size:16px;font-weight:700;color:#0f1115;line-height:1.25;">${title}</div>
    </div>
    <div style="height:1px;background:#f4f5f7;margin-bottom:10px;"></div>
    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;">
      <div style="font-size:13px;font-weight:600;color:#1f2937;">${fromTxt} — ${toTxt}</div>
      <div style="font-size:13px;color:#4b5563;white-space:nowrap;">${diff}</div>
    </div>
    ${election}${desc}${comment}
  </div>`;
}

/* The election day and turnout on one line, then the seat bar and the list of
   seat-winning parties — the same block the detail card's „Избори“ section
   opens with, drawn from the global `.election-seat*` classes. */
function electionTooltipHtml(election: Election): string {
  return `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-top:12px;padding-top:10px;border-top:1px solid #f4f5f7;">
      <div style="font-size:13px;font-weight:600;color:#1f2937;">Избори · ${humanDate(election.date)}</div>
      <div style="font-size:13px;color:#4b5563;white-space:nowrap;">активност ${formatPercent(election.activity)}</div>
    </div>${electionSeatsHtml(election)}`;
}
