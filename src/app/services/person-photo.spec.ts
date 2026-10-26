import { MagnitskyPerson, PersonEntry } from '../models';
import { exactNameKey, indexPeople, personByExactName, personByName, toPersonRoster } from './person-photo';

const sanctioned: MagnitskyPerson[] = [
  {
    name: 'Делян Пеевски',
    fullName: 'Делян Славчев Пеевски',
    photo: 'assets/delyan-peevski.png',
    aliases: ['Delyan Peevski'],
    items: [],
  },
  {
    name: 'Илко Желязков',
    fullName: 'Илко Димитров Желязков',
    photo: 'assets/ilko-zhelyazkov.png',
    items: [],
  },
];

const registry: PersonEntry[] = [
  { name: 'Делян Пеевски', photo: 'assets/persons/wrong-peevski.jpg' },
  { name: 'Бойко Борисов', fullName: 'Бойко Методиев Борисов', photo: 'assets/persons/boyko-borisov.jpg' },
];

describe('toPersonRoster', () => {
  it('keeps the magnitsky.json record for a person listed in both files', () => {
    const roster = toPersonRoster(sanctioned, registry);

    expect(roster.filter((person) => person.name === 'Делян Пеевски').length).toBe(1);
    expect(personByName('Делян Пеевски', roster)?.photo).toBe('assets/delyan-peevski.png');
  });

  it('adds registry people the sanctioned list does not cover', () => {
    const roster = toPersonRoster(sanctioned, registry);

    expect(personByName('Бойко Борисов', roster)?.photo).toBe('assets/persons/boyko-borisov.jpg');
    expect(personByName('Бойко Методиев Борисов', roster)?.photo).toBe('assets/persons/boyko-borisov.jpg');
  });

  it('does not match a registry person by bare surname', () => {
    const roster = toPersonRoster([], registry);

    expect(personByName('Борисов', roster)).toBeUndefined();
  });

  it('still matches a sanctioned person by bare surname', () => {
    const roster = toPersonRoster(sanctioned, []);

    expect(personByName('Пеевски', roster)?.photo).toBe('assets/delyan-peevski.png');
  });
});

describe('personByExactName', () => {
  /* How the roles grid resolves its bars. The namesakes are the real ones from the
     dataset: Росен Желязков against sanctioned Илко Желязков. */
  const withNamesake: PersonEntry[] = [{ name: 'Росен Желязков', photo: 'assets/persons/rosen-zhelyazkov.jpg' }];

  it('does not hand a namesake the sanctioned person’s portrait', () => {
    const roster = toPersonRoster(sanctioned, withNamesake);

    expect(personByExactName('Росен Желязков', roster)?.photo).toBe('assets/persons/rosen-zhelyazkov.jpg');
  });

  it('leaves an unregistered namesake without a portrait rather than guessing', () => {
    const roster = toPersonRoster(sanctioned, []);

    expect(personByExactName('Георги Николов', roster)).toBeUndefined();
    expect(personByExactName('Росен Желязков', roster)).toBeUndefined();
  });

  it('still resolves a sanctioned person who also holds an office', () => {
    const roster = toPersonRoster(sanctioned, []);

    expect(personByExactName('Делян Пеевски', roster)?.photo).toBe('assets/delyan-peevski.png');
  });

  it('ignores casing and repeated whitespace', () => {
    const roster = toPersonRoster([], withNamesake);

    expect(personByExactName('  росен   ЖЕЛЯЗКОВ ', roster)?.photo).toBe('assets/persons/rosen-zhelyazkov.jpg');
  });
});

describe('indexPeople', () => {
  /* The same answers as personByExactName, from one normalisation per roster
     entry: what the bar builder uses to resolve hundreds of names per rebuild. */
  const withNamesake: PersonEntry[] = [{ name: 'Росен Желязков', photo: 'assets/persons/rosen-zhelyazkov.jpg' }];

  it('resolves an exact name, ignoring casing and repeated whitespace', () => {
    const index = indexPeople(toPersonRoster(sanctioned, withNamesake));

    expect(index.get(exactNameKey('  росен   ЖЕЛЯЗКОВ '))?.photo).toBe('assets/persons/rosen-zhelyazkov.jpg');
    expect(index.get(exactNameKey('Делян Пеевски'))?.photo).toBe('assets/delyan-peevski.png');
  });

  it('never matches a bare surname', () => {
    const index = indexPeople(toPersonRoster(sanctioned, withNamesake));

    expect(index.get(exactNameKey('Желязков'))).toBeUndefined();
    expect(index.get(exactNameKey('Пеевски'))).toBeUndefined();
  });

  it('lets the first roster entry win a name collision, as personByExactName does', () => {
    const twice = [...toPersonRoster(sanctioned, []), ...toPersonRoster([], registry)];
    const index = indexPeople(twice);

    expect(index.get(exactNameKey('Делян Пеевски'))?.photo).toBe(personByExactName('Делян Пеевски', twice)?.photo);
    expect(index.get(exactNameKey('Делян Пеевски'))?.photo).toBe('assets/delyan-peevski.png');
  });
});
