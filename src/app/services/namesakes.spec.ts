import { MagnitskyEvent } from '../models';
import { buildCatalog } from './catalog';
import { withNamesakesApart } from './namesakes';
import { RoleGroup } from './role-order';

const namesakeEvent: MagnitskyEvent = {
  title: 'Убийството на Николай Тодоров',
  date: '2003-10-08',
  category: 'murder',
  victims: [{ name: 'Николай Тодоров', namesake: 'бизнесмен' }],
  sources: [],
};
const plainEvent: MagnitskyEvent = {
  title: 'Убийството на Красимир Димитров – Къро',
  date: '2010-01-01',
  category: 'murder',
  victims: [{ name: 'Красимир Димитров', nickname: 'Къро' }],
  sources: [],
};

describe('withNamesakesApart', () => {
  it('joins the qualifier to the name and drops the field', () => {
    const [event] = withNamesakesApart([namesakeEvent]);

    expect(event.victims).toEqual([{ name: 'Николай Тодоров (бизнесмен)' }]);
  });

  it('keeps the nickname of a namesake', () => {
    const [event] = withNamesakesApart([{ ...namesakeEvent, victims: [{ name: 'Иван Иванов', nickname: 'Ивей', namesake: 'бизнесмен' }] }]);

    expect(event.victims).toEqual([{ name: 'Иван Иванов (бизнесмен)', nickname: 'Ивей' }]);
  });

  it('returns an event with no namesake untouched', () => {
    const [event] = withNamesakesApart([plainEvent]);

    expect(event).toBe(plainEvent);
  });

  it('leaves the input events as they were', () => {
    withNamesakesApart([namesakeEvent]);

    expect(namesakeEvent.victims).toEqual([{ name: 'Николай Тодоров', namesake: 'бизнесмен' }]);
  });
});

describe('buildCatalog with a namesake', () => {
  const roles = [
    {
      name: 'Председател на Народното събрание',
      items: [{ name: 'Николай Тодоров', value: ['1990-07-17', '1991-10-02'] }],
    },
  ] as unknown as RoleGroup[];
  const persons = [{ name: 'Николай Тодоров', photo: 'assets/persons/nikolay-todorov.jpg', items: [] }];

  it('gives the victim a page of their own, without the office-holder’s portrait or offices', () => {
    const catalog = buildCatalog({ events: [namesakeEvent], persons, roles });
    const victim = catalog.personBySlug.get('nikolay-todorov-biznesmen');
    const official = catalog.personBySlug.get('nikolay-todorov');

    expect(victim?.name).toBe('Николай Тодоров (бизнесмен)');
    expect(victim?.photo).toBeUndefined();
    expect(victim?.offices).toEqual([]);
    expect(victim?.victimOf).toBe(1);
    expect(official?.victimOf).toBe(0);
    expect(official?.photo).toBe('assets/persons/nikolay-todorov.jpg');
  });

  it('draws the event’s victim pill with initials, not the office-holder’s face', () => {
    const catalog = buildCatalog({ events: [namesakeEvent], persons, roles });
    const [pill] = catalog.events[0].victims;

    expect(pill.pill.name).toBe('Николай Тодоров (бизнесмен)');
    expect(pill.pill.photo).toBeUndefined();
    expect(pill.slug).toBe('nikolay-todorov-biznesmen');
  });
});
