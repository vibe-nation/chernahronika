import { buildEventLines, countGroupEvents, groupsOfVictims } from './event-lines';
import { toPersonRoster } from './person-photo';
import { MagnitskyEvent } from '../models';

const people = toPersonRoster(
  [{ name: 'Бойко Борисов', fullName: 'Бойко Методиев Борисов', photo: 'assets/persons/boyko-borisov.jpg', dateOfBirth: '1959-06-13', items: [] }],
  []
);

const events: MagnitskyEvent[] = [
  { title: 'Второ', date: '2003-11-29', category: 'murder', victims: [{ name: 'Иван Иванов', nickname: 'Къро' }], persons: ['Бойко Борисов'], sources: [] },
  { title: 'Първо', date: '2003-10-08', category: 'attempt', sources: [] },
  { title: 'Без категория', date: '2010-01-01', sources: [] },
];

describe('buildEventLines', () => {
  it('keeps every event, in input order, paired with its line input', () => {
    const lines = buildEventLines(events, people);

    expect(lines.map((line) => line.event)).toEqual(events);
    expect(lines.map((line) => line.input.name)).toEqual(['Второ', 'Първо', 'Без категория']);
    expect(lines.map((line) => line.input.date)).toEqual(['2003-11-29', '2003-10-08', '2010-01-01']);
  });

  it('measures sincePrevious against every event, whatever the switches later hide', () => {
    const lines = buildEventLines(events, people);

    expect(lines[0].input.sincePrevious).toBe('1 месец и 21 дни от предишния опит за убийство');
    expect(lines[1].input.sincePrevious).toBeNull();
    expect(lines[2].input.sincePrevious).toBeNull();
  });

  it('flattens victims to their names and gives the tooltip a pill per victim, then per tagged person, with portrait and age', () => {
    const [line] = buildEventLines(events, people);

    expect(line.input.victims).toEqual(['Иван Иванов']);
    expect(line.input.personPills.map((pill) => pill.name)).toEqual(['Иван Иванов', 'Бойко Борисов']);
    expect(line.input.personPills[0].nickname).toBe('Къро');
    expect(line.input.personPills[1].photo).toBe('assets/persons/boyko-borisov.jpg');
    expect(line.input.personPills[1].age).toBe(44);
  });

  it('gives a victim with a roster entry their portrait in the tooltip', () => {
    const roster = toPersonRoster([], [{ name: 'Михаил Михов', photo: 'assets/persons/mihail-mihov.jpg' }]);
    const death: MagnitskyEvent = { title: 'Смъртта', date: '2011-03-30', victims: [{ name: 'Михаил Михов', nickname: 'Мишо Бирата' }], sources: [] };

    const [pill] = buildEventLines([death], roster)[0].input.personPills;

    expect(pill).toEqual(jasmine.objectContaining({ name: 'Михаил Михов', nickname: 'Мишо Бирата', photo: 'assets/persons/mihail-mihov.jpg' }));
  });
});

describe('groupsOfVictims', () => {
  interface Row {
    title: string;
    victims?: { name: string }[];
  }
  const alpha: Row = { title: 'А', victims: [{ name: 'Иван Иванов' }] };
  const beta: Row = { title: 'Б', victims: [{ name: 'Петър Петров' }, { name: 'Иван Иванов' }] };
  const gamma: Row = { title: 'В', victims: [{ name: 'Петър Петров' }] };
  const noVictims: Row = { title: 'Г' };
  const groups = [
    { year: '2003', events: [alpha, noVictims] },
    { year: '2004', events: [gamma] },
    { year: '2005', events: [beta] },
  ];

  it('keeps only the events carrying one of the names, in their years', () => {
    expect(groupsOfVictims(groups, new Set(['Иван Иванов']))).toEqual([
      { year: '2003', events: [alpha] },
      { year: '2005', events: [beta] },
    ]);
  });

  it('adds the people up: an event of either name stays, once', () => {
    const result = groupsOfVictims(groups, new Set(['Иван Иванов', 'Петър Петров']));

    expect(result.flatMap((group) => group.events)).toEqual([alpha, gamma, beta]);
  });

  it('leaves nothing for a name no event carries', () => {
    expect(groupsOfVictims(groups, new Set(['Бойко Борисов']))).toEqual([]);
  });
});

describe('countGroupEvents', () => {
  it('adds up the events across the years', () => {
    expect(countGroupEvents([{ events: [{}, {}] }, { events: [{}] }])).toBe(3);
  });

  it('is zero with no years', () => {
    expect(countGroupEvents([])).toBe(0);
  });
});
