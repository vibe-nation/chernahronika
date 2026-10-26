import { RoleOrder, UNTAGGED_SECTION_KEY, applyOrder, canonicalOrder, sectionKeyOf } from '../role-order';
import { SEL_DIMMED, SEL_NONE, SEL_RELATED, SEL_SELECTED, V } from './content';
import {
  GanttSeriesData,
  SANCTION_ROLE_NAME,
  TAG_HEADER_PREFIX,
  buildGanttCategories,
  dimGanttSeries,
  groupsByTag,
  groupsOfPerson,
  hexToRgba,
  highlightGanttSeries,
  latestTenureIn,
  emphasisedLineNames,
  closedLine,
  paintEventLineData,
  relatedTenuresIn,
} from './utils';

function group(name: string, tag: string[], items: unknown[] = [{ value: ['2000-01-01', '2004-01-01'] }]) {
  return { name, tag, items };
}

describe('groupsByTag', () => {
  it('orders buckets by first appearance in the input array', () => {
    const { groups, tagAt } = groupsByTag([
      group('Главен прокурор', ['Съдебна власт']),
      group('Президент', []),
      group('Председател на ДАНС', ['Спецслужби']),
      group('Председател на ВАС', ['Съдебна власт']),
    ]);
    expect(groups.map((g) => g.name)).toEqual(['Главен прокурор', 'Председател на ВАС', 'Президент', 'Председател на ДАНС']);
    expect(tagAt.get(0)).toBe('Съдебна власт');
    expect(tagAt.get(3)).toBe('Спецслужби');
  });

  it('emits no header for the untagged bucket', () => {
    const { tagAt } = groupsByTag([group('Президент', []), group('Главен прокурор', ['Съдебна власт'])]);
    expect(tagAt.get(0)).toBeUndefined();
    expect(tagAt.get(1)).toBe('Съдебна власт');
  });

  it('keeps every tag contiguous', () => {
    const { groups } = groupsByTag([
      group('Президент', []),
      group('Главен прокурор', ['Съдебна власт']),
      group('Министър-председател', []),
      group('Председател на ВАС', ['Съдебна власт']),
    ]);
    const tags = groups.map((g) => g.tag[0] ?? '');
    expect(tags).toEqual(['', '', 'Съдебна власт', 'Съдебна власт']);
  });

  /* The regression guard for this whole change: an array arranged by
     canonicalOrder must come out of the new groupsByTag exactly as the old
     untagged-first-then-alphabetical implementation produced it. */
  it('reproduces the historical default when fed a canonically ordered array', () => {
    const raw = [
      group('Президент', []),
      group('Министър-председател', []),
      group('Главен прокурор', ['Съдебна власт']),
      group('Председател на ВАС', ['Съдебна власт']),
      group('Министър на вътрешните работи', ['Спецслужби']),
      group('Шеф на НАП', []),
    ];
    const { groups, tagAt } = groupsByTag(applyOrder(raw, canonicalOrder(raw)));
    expect(groups.map((g) => g.name)).toEqual([
      'Президент',
      'Министър-председател',
      'Шеф на НАП',
      'Министър на вътрешните работи',
      'Главен прокурор',
      'Председател на ВАС',
    ]);
    expect(tagAt.get(3)).toBe('Спецслужби');
    expect(tagAt.get(4)).toBe('Съдебна власт');
  });

  /* Guards the invariant IndexComponent.rebuildRoleSections relies on to open a
     new panel section: an untagged bucket sitting between two tagged buckets
     (as a dragged section order can produce) gets no tagAt entry at all, not
     even at the index where it begins — the caller must detect that boundary
     itself by comparing section keys, not by checking `tagAt.get(index)`. */
  it('records no tagAt entry where the untagged bucket begins, even mid-array', () => {
    const { groups, tagAt } = groupsByTag([
      group('Главен прокурор', ['Съдебна власт']),
      group('Председател на ВАС', ['Съдебна власт']),
      group('Президент', []),
      group('Министър-председател', []),
      group('Министър на вътрешните работи', ['Спецслужби']),
    ]);
    expect(groups.map((g) => g.name)).toEqual(['Главен прокурор', 'Председател на ВАС', 'Президент', 'Министър-председател', 'Министър на вътрешните работи']);
    expect(tagAt.get(0)).toBe('Съдебна власт');
    expect(tagAt.get(2)).toBeUndefined();
    expect(tagAt.get(4)).toBe('Спецслужби');
    expect([...tagAt.keys()]).toEqual([0, 4]);
  });
});

/* This is the invariant that makes onRoleDrop/onSectionDrop correct: applying
   a RoleOrder to the raw groups array and then re-bucketing it with
   groupsByTag has to reproduce that same RoleOrder — section by section, and
   institution by institution within each section — or a drag in the panel
   would land on the wrong row in the chart. */
describe('panel index <-> RoleOrder index correspondence', () => {
  it('reproduces a permuted order (untagged bucket not first) when the emitted groups are chunked by section key', () => {
    const raw = [
      group('Президент', []),
      group('Министър-председател', []),
      group('Главен прокурор', ['Съдебна власт']),
      group('Председател на ВАС', ['Съдебна власт']),
      group('Министър на вътрешните работи', ['Спецслужби']),
      group('Шеф на НАП', []),
    ];
    const order: RoleOrder = {
      sections: ['Съдебна власт', 'Спецслужби', UNTAGGED_SECTION_KEY],
      roles: {
        'Съдебна власт': ['Председател на ВАС', 'Главен прокурор'],
        Спецслужби: ['Министър на вътрешните работи'],
        [UNTAGGED_SECTION_KEY]: ['Шеф на НАП', 'Президент', 'Министър-председател'],
      },
    };

    const { groups } = groupsByTag(applyOrder(raw, order));

    // Chunk the emitted groups by section key, in the sequence they appear.
    const chunks: { key: string; names: string[] }[] = [];
    groups.forEach((g: any) => {
      const key = sectionKeyOf(g);
      if (!chunks.length || chunks[chunks.length - 1].key !== key) chunks.push({ key, names: [] });
      chunks[chunks.length - 1].names.push(g.name);
    });

    expect(chunks.map((c) => c.key)).toEqual(order.sections);
    chunks.forEach((c) => expect(c.names).toEqual(order.roles[c.key]));
  });
});

describe('buildGanttCategories', () => {
  it('prefixes taxonomy headers and marks them as group starts', () => {
    const { labels, isGroupStart } = buildGanttCategories([group('Президент', []), group('Главен прокурор', ['Съдебна власт'])]);
    expect(labels).toEqual(['Президент', TAG_HEADER_PREFIX + 'Съдебна власт', 'Главен прокурор']);
    expect(isGroupStart).toEqual([true, true, true]);
  });

  it('marks stacked lanes of one institution as non-starts', () => {
    const overlapping = [{ value: ['2000-01-01', '2008-01-01'] }, { value: ['2002-01-01', '2006-01-01'] }];
    const { labels, isGroupStart } = buildGanttCategories([group('Президент', [], overlapping)]);
    expect(labels).toEqual(['Президент', '\0Президент']);
    expect(isGroupStart).toEqual([true, false]);
  });
});

/* A gantt data item, trimmed to what the dimmer reads: the person slots and
   `value[7]`/`value[8]`, the selection state and its opacity. */
function ganttItem(name: string, groupName: string) {
  return {
    content: { name, group: groupName, photoOnGroup: false },
    name,
    value: [0, 1_000, 2_000, `${name}@`, 'role', 'gantt', 0, SEL_NONE, 1],
  };
}

/* The series as the page holds them: an id and its items, loosely typed here
   because the items above are trimmed to what each helper reads. */
function series(id: string, ...items: any[]): GanttSeriesData {
  return { id, data: items };
}

describe('dimGanttSeries', () => {
  it('dims every bar when nobody is filtered', () => {
    const [dimmed] = dimGanttSeries([series('gantt-roles', ganttItem('Бойко Борисов', 'МВР'), ganttItem('Делян Пеевски', 'ДПС'))], new Set(), 0.4);

    for (const item of dimmed.data) {
      expect(item.value[V.sel]).toBe(SEL_DIMMED);
      expect(item.value[V.dim]).toBe(0.4);
    }
  });

  it('keeps the filtered person lit and dims the rest', () => {
    const [dimmed] = dimGanttSeries(
      [series('gantt-roles', ganttItem('Бойко Борисов', 'МВР'), ganttItem('Делян Пеевски', 'ДПС'))],
      new Set(['Бойко Борисов']),
      0.4
    );

    const [lit, rest] = dimmed.data;
    expect(lit.value[V.sel]).toBe(SEL_NONE);
    expect(lit.value[V.dim]).toBe(1);
    expect(rest.value[V.sel]).toBe(SEL_DIMMED);
    expect(rest.value[V.dim]).toBe(0.4);
  });

  it('hands back the same data when nothing changes, so the caller can skip the update', () => {
    const once = dimGanttSeries([series('gantt-roles', ganttItem('Бойко Борисов', 'МВР'))], new Set(), 0.4);
    const twice = dimGanttSeries(once, new Set(), 0.4);

    expect(twice[0].data).toBe(once[0].data);
    expect(dimGanttSeries(once, new Set(), 0.7)[0].data).not.toBe(once[0].data);
  });
});

describe('highlightGanttSeries', () => {
  const grid = () =>
    series(
      'gantt-roles',
      ganttItem('Делян Пеевски', 'Председател на ДАНС'),
      ganttItem('Ирена Кръстева', 'Спортен тотализатор'),
      ganttItem('Бойко Борисов', 'МВР')
    );

  it('marks the clicked bar selected and everyone else dimmed', () => {
    const [{ data }] = highlightGanttSeries([grid()], 'gantt-roles', 0, 0.4);

    expect(data[0].value[V.sel]).toBe(SEL_SELECTED);
    expect(data[1].value[V.sel]).toBe(SEL_DIMMED);
    expect(data[2].value[V.sel]).toBe(SEL_DIMMED);
  });

  it('keeps the picked people as they were, undimmed and unringed', () => {
    const [{ data }] = highlightGanttSeries([grid()], 'gantt-roles', 0, 0.4, new Set(['Ирена Кръстева', 'Бойко Борисов']));

    expect(data[0].value[V.sel]).toBe(SEL_SELECTED);
    expect(data[1].value[V.sel]).toBe(SEL_NONE);
    expect(data[2].value[V.sel]).toBe(SEL_NONE);
  });

  it('lights the rest of the clicked person’s career on every grid', () => {
    const roles = series('gantt-roles', ganttItem('Делян Пеевски', 'Председател на ДАНС'), ganttItem('Делян Пеевски', 'Народен представител'));
    const magnitsky = series('gantt-magnitsky', {
      ...ganttItem('Народен представител', 'Делян Пеевски'),
      content: { name: 'Народен представител', group: 'Делян Пеевски', photoOnGroup: true },
    });
    const [first, second] = highlightGanttSeries([roles, magnitsky], 'gantt-roles', 0, 0.4);

    expect(first.data.map((item) => item.value[V.sel])).toEqual([SEL_SELECTED, SEL_RELATED]);
    expect(second.data[0].value[V.sel]).toBe(SEL_RELATED);
  });
});

/* A bar with a real span, for the helpers that pick between a person's
   tenures. `photoOnGroup` flips the person slot the way `gantt-magnitsky`
   does: there the group is the person and `name` is the office. */
function tenure(name: string, groupName: string, from: number, photoOnGroup = false) {
  return {
    content: { name, group: groupName, photoOnGroup, from, to: from + 1_000 },
    name,
    value: [0, from, from + 1_000, `${name}@`, 'role', 'gantt', 0, SEL_NONE, 1],
  };
}

describe('latestTenureIn', () => {
  it('returns the bar whose tenure starts last, across both grids', () => {
    const grids = [
      series('gantt-roles', tenure('Делян Пеевски', 'Председател на ДАНС', 2_000), tenure('Бойко Борисов', 'МВР', 9_000)),
      series('gantt-magnitsky', tenure('Народен представител', 'Делян Пеевски', 5_000, true)),
    ];

    expect(latestTenureIn(grids, 'Делян Пеевски')).toEqual(jasmine.objectContaining({ seriesId: 'gantt-magnitsky', dataIndex: 0 }));
  });

  it('matches the name exactly, so a namesake surname finds nothing', () => {
    const grids = [series('gantt-roles', tenure('Илко Желязков', 'ДАНС', 2_000))];

    expect(latestTenureIn(grids, 'Росен Желязков')).toBeNull();
    expect(latestTenureIn(grids, 'Желязков')).toBeNull();
  });

  it('ignores series that are not gantt grids', () => {
    expect(latestTenureIn([series('line-0', tenure('Бойко Борисов', 'МВР', 2_000))], 'Бойко Борисов')).toBeNull();
  });
});

describe('relatedTenuresIn', () => {
  it('lists the person’s offices once each, oldest first, with the clicked bar marked current', () => {
    const roles = series(
      'gantt-roles',
      tenure('Делян Пеевски', 'Председател на ДАНС', 2_000),
      tenure('Бойко Борисов', 'МВР', 1_000),
      tenure('Делян Пеевски', 'Народен представител', 5_000)
    );
    /* His own row on the other grid repeats the ДАНС tenure and adds the
       sanction, which is not an office. */
    const magnitsky = series(
      'gantt-magnitsky',
      tenure('Председател на ДАНС', 'Делян Пеевски', 2_000, true),
      tenure(SANCTION_ROLE_NAME, 'Делян Пеевски', 9_000, true)
    );

    const rows = relatedTenuresIn([roles, magnitsky], 'gantt-roles', 2);

    expect(rows.map((row) => [row.role, row.from, row.isCurrent])).toEqual([
      ['Председател на ДАНС', 2_000, false],
      ['Народен представител', 5_000, true],
    ]);
  });

  it('is empty for a bar that belongs to no one', () => {
    expect(relatedTenuresIn([series('gantt-roles', tenure('', 'Президент', 2_000))], 'gantt-roles', 0)).toEqual([]);
  });
});

describe('emphasisedLineNames', () => {
  it('is the selected line and the lit ones, and nothing when neither is set', () => {
    expect(emphasisedLineNames('A', new Set(['B']))).toEqual(new Set(['A', 'B']));
    expect(emphasisedLineNames(null, new Set())).toEqual(new Set());
  });
});

describe('paintEventLineData', () => {
  const base = { color: '#990000', type: 'dashed', width: 1 };
  const line = (name: string, day: string) => ({ name, xAxis: day, content: { lineStyle: base }, lineStyle: base });
  const four = () => [line('A', '2003-01-01'), line('B', '2004-01-01'), line('C', '2005-01-01'), line('D', '2006-01-01')];

  it('thickens the lit lines, the selected one a pixel more, and fades the rest to the rest opacity', () => {
    const { lines } = paintEventLineData(four(), 'A', new Set(['B', 'C']), 0.4);

    expect(lines.map((item) => item.lineStyle.width)).toEqual([4, 3, 3, 1]);
    expect(lines.map((item) => item.lineStyle.opacity)).toEqual([1, 1, 1, 0.4]);
    expect(lines.map((item) => item.lineStyle.type)).toEqual(['dashed', 'dashed', 'dashed', 'dashed']);
  });

  it('draws a white rim under every lit line and a black stroke alone under the selected one', () => {
    const { rims } = paintEventLineData(four(), 'B', new Set(['C']), 1);

    expect(rims.map((rim) => [rim.xAxis, rim.lineStyle.color, rim.lineStyle.width])).toEqual([
      ['2004-01-01', '#000', 8],
      ['2005-01-01', '#fff', 5],
    ]);
    expect(rims.every((rim) => rim.lineStyle.type === 'solid')).toBeTrue();
  });

  it('keeps the selected line at its own width under the cursor, and only that line', () => {
    const { lines } = paintEventLineData(four(), 'A', new Set(['B']), 1);

    expect(lines[0].emphasis).toEqual({ lineStyle: { color: lines[0].lineStyle.color, width: 4 } });
    expect(lines[1].emphasis).toBeUndefined();
    expect(lines[2].emphasis).toBeUndefined();
  });

  it('brightens the selected line alone, and gives the colour back with the selection', () => {
    const data = four();
    const { lines } = paintEventLineData(data, 'A', new Set(['B']), 1);

    expect(lines[0].lineStyle.color).not.toBe('#990000');
    expect(lines[1].lineStyle.color).toBe('#990000');
    expect(lines[2].lineStyle.color).toBe('#990000');
    expect(paintEventLineData(data, null).lines[0].lineStyle.color).toBe('#990000');
  });

  it('leaves every line at rest and no rims when nothing is lit', () => {
    const { lines, rims } = paintEventLineData(four(), null, new Set(), 0.4);

    expect(lines.every((item) => item.lineStyle.width === 1 && item.lineStyle.opacity === 0.4)).toBeTrue();
    expect(rims).toEqual([]);
  });
});

describe('closedLine', () => {
  it('names the line that was just closed', () => expect(closedLine('A', null)).toBe('A'));
  it('names none when another line opens in its place', () => expect(closedLine('A', 'B')).toBeNull());
  it('names none while a line is open', () => expect(closedLine(null, 'B')).toBeNull());
  it('names none on a repaint with nothing open before or after', () => expect(closedLine(null, null)).toBeNull());
});

describe('groupsOfPerson', () => {
  const groups = [
    { name: 'Министър-председател', items: [{ name: 'Бойко Борисов' }, { name: 'Кирил Петков' }] },
    { name: 'Народно събрание', items: [{ name: '48-о НС' }] },
    { name: 'Министър на вътрешните работи', items: [{ name: 'Бойко Борисов' }, { name: 'Бойко Борисов' }] },
    { name: 'Председател на ДАНС', mandate: [] },
  ];

  it('lists every group holding a tenure of the person, once each, in input order', () => {
    expect(groupsOfPerson(groups, 'Бойко Борисов')).toEqual(['Министър-председател', 'Министър на вътрешните работи']);
  });

  it('matches the name exactly and copes with groups that have no items', () => {
    expect(groupsOfPerson(groups, 'Борисов')).toEqual([]);
    expect(groupsOfPerson(groups, 'Никой')).toEqual([]);
  });
});

describe('hexToRgba', () => {
  it('converts long and short hex', () => {
    expect(hexToRgba('#64748b', 0.5)).toBe('rgba(100, 116, 139, 0.5)');
    expect(hexToRgba('#fff')).toBe('rgba(255, 255, 255, 1)');
  });

  it('falls back to the neutral grey instead of throwing, so one odd colour cannot blank the series', () => {
    expect(() => hexToRgba('rgb(1, 2, 3)', 0.5)).not.toThrow();
    expect(hexToRgba('rgb(1, 2, 3)', 0.5)).toBe('rgba(100, 116, 139, 0.5)');
    expect(hexToRgba('', 0.2)).toBe('rgba(100, 116, 139, 0.2)');
  });
});
