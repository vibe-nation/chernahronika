import { Election } from '../models';
import {
  assemblyNumber,
  attachElections,
  electionSeatsHtml,
  electionSources,
  ELECTION_DATA_BASE,
  formatPercent,
  formatVotes,
  PARLIAMENT_GROUP_NAME,
  ParliamentBar,
  partyColor,
  seatRows,
  totalSeats,
} from './elections';

/* Shape mirrors elections.json: the normaliser's `alias` beside the ballot
   name, `mandates` only where ЦИК published a seat, protocol figures as
   `{ value, quote }`. Numbers are small and made up. */
const NS48: Election = {
  date: '2022-10-02',
  id: 'ns2022',
  assembly: 48,
  description: 'Избори за 48-то Народно събрание',
  activity: 39.41,
  metrics: {
    registered: { value: 1000, quote: 'Избиратели по списък\t1 000' },
    voted: { value: 394, quote: 'Гласували\t394' },
    validTotal: { value: 380, quote: 'Действителни\t380' },
    validNone: { value: 10, quote: 'Не подкрепям никого\t10' },
    invalid: { value: 14, quote: 'Недействителни\t14' },
    barrier: { value: 15, meta_source: 'calculated' },
    parties: [
      { name: 'ПП "Малка партия"', alias: 'МАЛКА', votes: 12, percent: 3.2 },
      { name: 'Движение за права и свободи – ДПС', alias: 'ДПС', votes: 60, percent: 16, mandates: 4 },
      { name: 'ГЕРБ-СДС', alias: 'ГЕРБ', votes: 120, percent: 32, mandates: 8 },
      { name: 'Нова & Партия', votes: 40, percent: 10.5, mandates: 3 },
    ],
  },
  sources: [
    { name: 'Резултати (ЦИК, текст)', url: 'data/2022-10-02-ns2022-result.txt' },
    { name: 'Резултати (ЦИК)', url: 'https://results.cik.bg/ns2022/rezultati/index.html' },
  ],
};

describe('assemblyNumber', () => {
  it('reads the ordinal off a Народно събрание bar name', () => {
    expect(assemblyNumber('48-о НС')).toBe(48);
    expect(assemblyNumber('51-во НС')).toBe(51);
    expect(assemblyNumber('36-о НС')).toBe(36);
  });

  it('has no number for the Grand National Assembly, which the election data does not cover', () => {
    expect(assemblyNumber('VII ВНС')).toBeNull();
    expect(assemblyNumber('')).toBeNull();
  });
});

describe('attachElections', () => {
  function groups(): { name: string; items: (ParliamentBar & { value: [string, string | null] })[] }[] {
    return [
      { name: 'Президент', items: [{ name: 'Някой Си', value: ['2000-01-01', null] }] },
      {
        name: PARLIAMENT_GROUP_NAME,
        items: [
          { name: 'VII ВНС', value: ['1990-07-10', '1991-10-02'] },
          { name: '48-о НС', value: ['2022-10-19', '2023-02-03'] },
        ],
      },
    ];
  }

  it('hangs each assembly’s election on its bar', () => {
    const roles = groups();
    attachElections(roles, [NS48]);
    expect(roles[1].items[1].election).toBe(NS48);
  });

  it('leaves a bar without election data untouched', () => {
    const roles = groups();
    attachElections(roles, [NS48]);
    expect('election' in roles[1].items[0]).toBeFalse();
    expect('election' in roles[0].items[0]).toBeFalse();
  });

  it('only looks at the Народно събрание group, whatever its position', () => {
    const roles = groups().reverse();
    attachElections(roles, [NS48]);
    expect(roles[0].items[1].election).toBe(NS48);
  });
});

describe('seatRows', () => {
  it('lists only the parties that won seats, most seats first', () => {
    expect(seatRows(NS48).map((row) => row.alias)).toEqual(['ГЕРБ', 'ДПС', 'Нова & Партия']);
  });

  it('falls back to the ballot name when the normaliser gave no alias', () => {
    const row = seatRows(NS48)[2];
    expect(row.alias).toBe('Нова & Партия');
    expect(row.name).toBe('Нова & Партия');
  });

  it('carries the seat share, which sums to the whole house', () => {
    const rows = seatRows(NS48);
    expect(rows[0].share).toBeCloseTo(8 / 15, 6);
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeCloseTo(1, 6);
  });

  it('colours a known party with its own colour and the rest deterministically', () => {
    const rows = seatRows(NS48);
    expect(rows[0].color).toBe(partyColor('ГЕРБ'));
    expect(rows[2].color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(rows[2].color).toBe(seatRows(NS48)[2].color);
  });
});

describe('totalSeats', () => {
  it('is the sum of the seats awarded', () => {
    expect(totalSeats(NS48)).toBe(15);
  });
});

describe('partyColor', () => {
  it('keeps ГЕРБ and БСП in their recognisable hues', () => {
    expect(partyColor('ГЕРБ').toLowerCase()).toBe('#5789c4');
    expect(partyColor('БСП').toLowerCase()).toBe('#df0000');
  });

  it('gives the two lists that split from ДПС distinct colours, so the seat bar shows two blocks', () => {
    expect(partyColor('ДПС-Ново начало')).not.toBe(partyColor('АПС'));
  });
});

describe('electionSources', () => {
  it('turns the snapshot’s citations into the card’s source shape', () => {
    const sources = electionSources(NS48);
    expect(sources[1]).toEqual({ name: 'Резултати (ЦИК)', link: ['https://results.cik.bg/ns2022/rezultati/index.html'] });
  });

  it('points a relative path at the izboren-den site, where the copy is served', () => {
    expect(electionSources(NS48)[0].link[0]).toBe(`${ELECTION_DATA_BASE}data/2022-10-02-ns2022-result.txt`);
  });
});

describe('electionSeatsHtml', () => {
  function render(election: Election): HTMLElement {
    const host = document.createElement('div');
    host.innerHTML = electionSeatsHtml(election);
    return host;
  }

  it('draws one bar segment per seat-winning party, widest first', () => {
    const segments = render(NS48).querySelectorAll('.election-seat');
    expect(segments.length).toBe(3);
    expect((segments[0] as HTMLElement).style.width).toBe(`${(800 / 15).toFixed(3)}%`);
  });

  it('names every party with its seats', () => {
    const text = render(NS48).textContent ?? '';
    expect(text).toContain('ГЕРБ');
    expect(text).toContain('8');
    expect(text).toContain('Нова & Партия');
  });

  it('escapes the party name rather than injecting it', () => {
    const hostile: Election = { ...NS48, metrics: { ...NS48.metrics, parties: [{ name: '<img src=x>', votes: 1, percent: 1, mandates: 1 }] } };
    expect(render(hostile).querySelector('img')).toBeNull();
  });
});

describe('formatVotes', () => {
  it('groups thousands the Bulgarian way, with a space', () => {
    expect(formatVotes(1081605).replace(/\s/g, ' ')).toBe('1 081 605');
    expect(formatVotes(394)).toBe('394');
  });
});

describe('formatPercent', () => {
  it('prints one decimal with a comma and the sign', () => {
    expect(formatPercent(30.535)).toBe('30,5 %');
    expect(formatPercent(4)).toBe('4,0 %');
  });
});
