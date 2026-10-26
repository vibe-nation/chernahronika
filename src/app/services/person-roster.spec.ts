import { MagnitskyEvent, Victim } from '../models';
import { RoleGroup } from './role-order';
import { collectPersonRoster, searchRoster } from './person-roster';

function event(title: string, date: string, victims?: Victim[]): MagnitskyEvent {
  return { title, date, victims, sources: [] };
}

/* Mirrors roles.json: one item per tenure, so a person with two mandates
   appears twice; Народно събрание lists assemblies, not people. */
const ROLES: RoleGroup[] = [
  { name: 'Президент', items: [{ name: 'Петър Стоянов' }, { name: 'Георги Първанов' }, { name: 'Георги Първанов' }] },
  { name: 'Министър-председател', items: [{ name: 'Андрей Луканов' }, { name: 'Андрей Луканов' }, { name: 'Бойко Борисов' }] },
  { name: 'Министър на вътрешните работи', items: [{ name: 'Ангел Петров' }] },
  { name: 'Народно събрание', items: [{ name: '48-о НС' }] },
];

const LUKANOV = event('Убийството на Андрей Луканов', '1996-10-02', [{ name: 'Андрей Луканов' }]);
const KARO = event('Убийството на Красимир Димитров – Къро', '2006-11-21', [{ name: 'Красимир Димитров', nickname: 'Къро' }]);
/* A title that names the place, not the person. */
const PCHELA = event('Взривът в ресторант „Пчела“', '2005-07-11', [{ name: 'Иван Тодоров' }]);
const ILIEV = event('Убийството на Георги Илиев', '2005-08-25', [{ name: 'Георги Илиев' }]);
/* Newest in the file but listed first, to show the roster sorts by date itself. */
const EVENTS = [ILIEV, KARO, LUKANOV, PCHELA];

const ROSTER = collectPersonRoster(ROLES, EVENTS);
const names = (entries: readonly { name: string }[]) => entries.map((entry) => entry.name);
const entry = (name: string) => ROSTER.find((candidate) => candidate.name === name)!;

describe('collectPersonRoster', () => {
  it('holds one entry per name, in Bulgarian alphabetical order', () => {
    expect(names(ROSTER)).toEqual([
      'Ангел Петров',
      'Андрей Луканов',
      'Бойко Борисов',
      'Георги Илиев',
      'Георги Първанов',
      'Иван Тодоров',
      'Красимир Димитров',
      'Петър Стоянов',
    ]);
  });

  it('counts tenures per office-holder', () => {
    expect(entry('Георги Първанов').tenures).toBe(2);
    expect(entry('Бойко Борисов').tenures).toBe(1);
  });

  it('skips the assemblies of Народно събрание — they are not people', () => {
    expect(names(ROSTER)).not.toContain('48-о НС');
  });

  it('gives a victim their events, oldest first, and their nickname', () => {
    expect(entry('Красимир Димитров').nickname).toBe('Къро');
    expect(entry('Красимир Димитров').events).toEqual([KARO]);
    expect(entry('Красимир Димитров').tenures).toBe(0);
  });

  it('merges an office-holder who was also a victim into one entry', () => {
    expect(entry('Андрей Луканов').tenures).toBe(2);
    expect(entry('Андрей Луканов').events).toEqual([LUKANOV]);
  });
});

describe('searchRoster', () => {
  it('lists only office-holders in the roles scope on an empty query', () => {
    expect(names(searchRoster(ROSTER, 'roles', ''))).toEqual(['Ангел Петров', 'Андрей Луканов', 'Бойко Борисов', 'Георги Първанов', 'Петър Стоянов']);
  });

  it('lists only victims in the victims scope on an empty query', () => {
    expect(names(searchRoster(ROSTER, 'victims', ''))).toEqual(['Андрей Луканов', 'Георги Илиев', 'Иван Тодоров', 'Красимир Димитров']);
  });

  it('answers a nickname in the victims scope', () => {
    expect(names(searchRoster(ROSTER, 'victims', 'къро'))).toEqual(['Красимир Димитров']);
  });

  it('answers nothing for a victim’s nickname in the roles scope', () => {
    expect(searchRoster(ROSTER, 'roles', 'къро')).toEqual([]);
  });

  it('reaches a victim through an event title that does not name them', () => {
    expect(names(searchRoster(ROSTER, 'victims', 'пчела'))).toEqual(['Иван Тодоров']);
  });

  it('finds a person who is both, in either scope', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'луканов'))).toEqual(['Андрей Луканов']);
    expect(names(searchRoster(ROSTER, 'victims', 'луканов'))).toEqual(['Андрей Луканов']);
  });

  it('puts a name that starts with the query ahead of one that merely contains it', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'пет'))).toEqual(['Петър Стоянов', 'Ангел Петров']);
  });

  it('matches office-holders by surname in the roles scope', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'първанов'))).toEqual(['Георги Първанов']);
  });

  it('matches the words of a query in any order', () => {
    expect(names(searchRoster(ROSTER, 'roles', 'борисов бойко'))).toEqual(['Бойко Борисов']);
  });

  it('answers a first name with a nickname', () => {
    expect(names(searchRoster(ROSTER, 'victims', 'красимир къро'))).toEqual(['Красимир Димитров']);
  });
});
