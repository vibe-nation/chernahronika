import { selectedEventColor } from './event-styles';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { CustomChart, LineChart } from 'echarts/charts';
import { GridComponent, MarkLineComponent } from 'echarts/components';
import { buildCurrentDateLine, buildGanttChart, buildMarkLine, buildMarkLineHalo } from './series';
import { dimGanttSeries, markLineHaloId, paintEventLineData } from './utils';
import { EVENT_LINE_SERIES_ID, ROLES_SERIES_ID } from './chart';
import { flashLine, paintDimOpacity, paintLineOpacity } from './live-paint';
import MarkerModel from 'echarts/lib/component/marker/MarkerModel.js';

echarts.use([GridComponent, MarkLineComponent, CanvasRenderer, CustomChart, LineChart]);

/* A real chart on a real canvas: the paint reaches into the zrender elements
   ECharts built from the series, and nothing short of ECharts itself builds
   them the same way. */
function mountChart(series: any[]) {
  const host = document.createElement('div');
  host.style.cssText = 'width:800px;height:300px;';
  document.body.appendChild(host);
  const chart = echarts.init(host, null, { renderer: 'canvas', width: 800, height: 300 });
  chart.setOption({ animation: false, xAxis: { type: 'time' }, yAxis: { type: 'category', data: ['Президент'] }, series });
  return {
    chart,
    dispose: () => {
      chart.dispose();
      host.remove();
    },
  };
}

/* Two office-holders: one ends in the past, one runs into the future, so the
   second bar has both a past and a future half. */
const groups = () => [
  {
    name: 'Президент',
    items: [
      { name: 'Иван', value: ['2000-01-01', '2004-01-01'] },
      { name: 'Петър', value: ['2004-01-01', '2040-01-01'] },
    ],
  },
];

describe('paintDimOpacity', () => {
  it('repaints every part of a dimmed bar at the new opacity and leaves the lit bars alone', () => {
    const gantt = buildGanttChart(groups(), 0, 1, ROLES_SERIES_ID);
    const [dimmed] = dimGanttSeries([{ id: gantt.id, data: gantt.data }], new Set(['Иван']), 0.4);
    const { chart, dispose } = mountChart([{ ...gantt, data: dimmed.data }]);
    try {
      expect(paintDimOpacity(chart, 0.7)).toBe(1);

      const data = (chart as any).getModel().getSeries()[0].getData();
      const bar = (name: string): any => data.getItemGraphicEl(dimmed.data.findIndex((item) => item.name === name));
      const opacity = (el: any, part: string) => el.childOfName(part).style.opacity;

      const petar = bar('Петър');
      expect(opacity(petar, 'past')).toBeCloseTo(0.7);
      expect(opacity(petar, 'future')).toBeCloseTo(0.175);
      expect(opacity(petar, 'accent')).toBeCloseTo(0.7);
      expect(opacity(petar, 'label')).toBeCloseTo(0.7);
      expect(opacity(bar('Иван'), 'past')).toBe(1);
    } finally {
      dispose();
    }
  });
});

describe('paintLineOpacity', () => {
  it('fades the rest of the event lines to the new opacity, keeps the lit ones and leaves other series alone', () => {
    /* `accent` lines are blue, the selected one a brighter blue, which nothing
       else on the chart draws: the rims are white and black, the now line green. */
    const eventStrokes = new Set(['#0000FF', selectedEventColor('#0000FF')]);
    const items = [
      { name: 'A', date: '2001-05-01', style: 'accent' },
      { name: 'B', date: '2002-05-01', style: 'accent' },
      { name: 'C', date: '2003-05-01', style: 'accent' },
    ];
    const line = buildMarkLine(items, false, 0, 0, 'Публикации', EVENT_LINE_SERIES_ID, undefined, '');
    const paint = paintEventLineData(line.markLine.data, 'B', new Set(), 0.4);
    const halo = buildMarkLineHalo(0, 0, markLineHaloId(EVENT_LINE_SERIES_ID));
    const { chart, dispose } = mountChart([
      buildCurrentDateLine(0),
      { ...halo, markLine: { ...halo.markLine, data: paint.rims } },
      { ...line, markLine: { ...line.markLine, data: paint.lines } },
      buildGanttChart(groups(), 0, 1, ROLES_SERIES_ID),
    ]);
    try {
      /* Every mark line on the chart, in paint order, as [stroke, opacity]. */
      const lines = (): [string, number][] =>
        (chart.getZr() as any).storage
          .getDisplayList(true)
          .filter((el: any) => el.type === 'ec-line')
          .map((el: any) => [el.style.stroke, el.style.opacity]);
      const eventLines = (all: [string, number][]) => all.filter(([stroke]) => eventStrokes.has(stroke)).map(([, opacity]) => opacity);
      const otherLines = (all: [string, number][]) => all.filter(([stroke]) => !eventStrokes.has(stroke));

      const before = lines();
      expect(eventLines(before)).toEqual([0.4, 1, 0.4]);

      expect(paintLineOpacity(chart, 0.8, new Set(['B']))).toBe(2);

      const after = lines();
      expect(eventLines(after)).toEqual([0.8, 1, 0.8]);
      expect(otherLines(after)).toEqual(otherLines(before));
    } finally {
      dispose();
    }
  });
});

describe('flashLine', () => {
  /* Two accent lines at rest, faded to 0.4 as an idle chart's lines can be;
     the bars give the time axis its extent — a chart of mark lines alone
     draws none of them. */
  function mountLines() {
    const items = [
      { name: 'A', date: '2001-05-01', style: 'accent' },
      { name: 'B', date: '2002-05-01', style: 'accent' },
    ];
    const line = buildMarkLine(items, false, 0, 0, 'Публикации', EVENT_LINE_SERIES_ID, undefined, '');
    const paint = paintEventLineData(line.markLine.data, null, new Set(), 0.4);
    const mounted = mountChart([{ ...line, markLine: { ...line.markLine, data: paint.lines } }, buildGanttChart(groups(), 0, 1, ROLES_SERIES_ID)]);
    const lineEl = (name: string): any => {
      const series = (mounted.chart as any)
        .getModel()
        .getSeries()
        .find((s: any) => s.id === EVENT_LINE_SERIES_ID);
      const data = MarkerModel.getMarkerModelFromSeries(series, 'markLine')!.getData()!;
      for (let i = 0; i < data.count(); i++) if (data.getName(i) === name) return (data.getItemGraphicEl(i) as any).childOfName('line');
      return null;
    };
    /* The glow band drawn beside the line, in the line's own group. */
    const haloOf = (name: string): any => lineEl(name)?.parent?.childOfName('closed-flash-halo') ?? null;
    return { ...mounted, lineEl, haloOf };
  }

  it('lights the named line with a wide glow band in its own colour at full opacity, and the stop puts it back at rest', () => {
    const { chart, dispose, lineEl, haloOf } = mountLines();
    try {
      const flash = flashLine(chart, 'B');
      expect(flash).not.toBeNull();
      expect(haloOf('B').style.stroke).toBe('#0000FF');
      expect(haloOf('B').style.lineWidth).toBeGreaterThan(lineEl('B').style.lineWidth * 4);
      expect(haloOf('B').silent).toBeTrue();
      expect(haloOf('A')).toBeNull();
      expect(lineEl('B').style.opacity).toBe(1);
      expect(lineEl('B').animators.length).toBeGreaterThan(0);
      expect(lineEl('A').animators.length).toBe(0);

      flash!.stop();
      expect(lineEl('B').animators.length).toBe(0);
      expect(haloOf('B')).toBeNull();
      expect(lineEl('B').style.opacity).toBeCloseTo(0.4);
      expect(flashLine(chart, 'nope')).toBeNull();
    } finally {
      dispose();
    }
  });

  /* A side panel closing resizes the chart about 400 ms after the close that
     started the glow, and the re-render stops every animation on the line:
     the page has to tell a cut glow from a finished one and light it again. */
  it('reports a glow a resize cut short as cut, and one stopped by hand as not', () => {
    const { chart, dispose, haloOf } = mountLines();
    try {
      const flash = flashLine(chart, 'B')!;
      expect(flash.cut()).toBeFalse();
      chart.resize({ width: 700, height: 300 });
      expect(flash.cut()).toBeTrue();
      /* The band stood where the line was: it goes with the cut. */
      expect(haloOf('B')).toBeNull();

      const again = flashLine(chart, 'B')!;
      again.stop();
      expect(again.cut()).toBeFalse();
    } finally {
      dispose();
    }
  });

  /* A zoom also re-renders the line and stops the glow, but no repaint of the
     page follows it; the next one may come minutes later, and a glow lit
     again then would flash a line the reader closed long ago. */
  it('no longer reports a cut glow as cut once it would have faded anyway', () => {
    const { chart, dispose } = mountLines();
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1));
    try {
      const flash = flashLine(chart, 'B')!;
      chart.resize({ width: 700, height: 300 });
      jasmine.clock().tick(2100);
      expect(flash.cut()).toBeTrue();
      jasmine.clock().tick(200);
      expect(flash.cut()).toBeFalse();
    } finally {
      jasmine.clock().uninstall();
      dispose();
    }
  });
});
