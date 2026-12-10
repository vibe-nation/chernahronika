import { eventSlug, personSlug } from './slugs';

describe('slugs', () => {
  it('writes an event as its day and its title', () => {
    expect(eventSlug({ date: '1989-11-10', title: 'Тодор Живков пада от власт' })).toBe('1989-11-10-todor-zhivkov-pada-ot-vlast');
  });

  it('cuts a long title at a word', () => {
    const slug = eventSlug({
      date: '2017-05-01',
      title: 'Алексей Петров: В поръчката на покушението срещу мен не участва само един човек, много ще се размирише',
    });
    expect(slug).toBe('2017-05-01-aleksey-petrov-v-porachkata-na-pokushenieto-sreshtu-men-ne');
    expect(slug.length).toBeLessThanOrEqual('2017-05-01-'.length + 60);
    expect(slug.endsWith('-')).toBeFalse();
  });

  it('writes a person in lower case Latin', () => {
    expect(personSlug('Бойко Борисов')).toBe('boyko-borisov');
    expect(personSlug('Иван Тодоров (адвокат)')).toBe('ivan-todorov-advokat');
  });
});
