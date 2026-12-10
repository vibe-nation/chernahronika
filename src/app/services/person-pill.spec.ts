import { personPillsHtml, toPersonPills, toVictimPills } from './person-pill';
import { toPersonRoster } from './person-photo';

describe('toVictimPills', () => {
  /* The real case: the 1994 victim's first name and patronymic are the minister's
     two names. */
  const roster = toPersonRoster([], [{ name: 'Цветан Цветанов', photo: 'assets/persons/tsvetan-tsvetanov.jpg' }]);

  it('does not lend a victim the portrait of an office-holder whose name is inside theirs', () => {
    expect(toVictimPills(['Цветан Цветанов Георгиев'], roster)[0].photo).toBeUndefined();
    expect(toPersonPills(['Цветан Цветанов Георгиев'], roster)[0].photo).toBe('assets/persons/tsvetan-tsvetanov.jpg');
  });

  it('still shows the portrait when the victim is the office-holder', () => {
    expect(toVictimPills(['Цветан Цветанов'], roster)[0].photo).toBe('assets/persons/tsvetan-tsvetanov.jpg');
  });
});

describe('personPillsHtml', () => {
  it('escapes the name and the photo path, since the tooltip is written with innerHTML', () => {
    const html = personPillsHtml([{ name: 'Иван <b>Иванов</b>', photo: 'x.jpg" onerror="alert(1)', initials: 'ИИ', age: 44 }]);

    expect(html).not.toContain('<b>');
    expect(html).toContain('Иван &lt;b&gt;Иванов&lt;/b&gt;');
    expect(html).toContain('src="x.jpg&quot; onerror=&quot;alert(1)"');
    expect(html).toContain('44 г.');
  });

  it('shows the initials when there is no portrait', () => {
    const html = personPillsHtml([{ name: 'Иван Иванов', initials: 'ИИ' }]);

    expect(html).not.toContain('<img');
    expect(html).toContain('person-pill-avatar--initials');
    expect(html).toContain('>ИИ<');
  });

  it('builds the same markup on every call', () => {
    const pills = [
      { name: 'Иван Иванов', initials: 'ИИ' },
      { name: 'Петър Петров', photo: 'p.jpg', initials: 'ПП' },
    ];

    expect(personPillsHtml(pills)).toBe(personPillsHtml(pills));
  });
});
